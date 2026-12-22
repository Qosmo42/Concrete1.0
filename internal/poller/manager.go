package poller

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math/rand"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/dquang0504/quotapulse/internal/providers"
)

const (
	DefaultSlots = 5
	MinSlots     = 1
	MaxSlots     = 50
)

type SlotStatus string

const (
	StatusIdle        SlotStatus = "idle"
	StatusChecking    SlotStatus = "checking"
	StatusWaiting     SlotStatus = "waiting_quota"
	StatusDownloading SlotStatus = "downloading"
	StatusCompleted   SlotStatus = "completed"
	StatusStopped     SlotStatus = "stopped"
	StatusError       SlotStatus = "error"
)

type SlotState struct {
	ID              int                  `json:"id"`
	InputURL        string               `json:"inputUrl"`
	Provider        providers.ProviderID `json:"provider"`
	ProviderLabel   string               `json:"providerLabel"`
	ResourceID      string               `json:"resourceId"`
	FileName        string               `json:"fileName"`
	Status          SlotStatus           `json:"status"`
	StatusText      string               `json:"statusText"`
	Attempts        int                  `json:"attempts"`
	DownloadedBytes int64                `json:"downloadedBytes"`
	TotalBytes      int64                `json:"totalBytes"`
	SpeedBPS        float64              `json:"speedBps"`
	NextRetryUnix   int64                `json:"nextRetryUnix"`
	SavedPath       string               `json:"savedPath"`
	LastChecked     string               `json:"lastChecked"`
	Running         bool                 `json:"running"`
}

type LogEntry struct {
	Time    string `json:"time"`
	SlotID  int    `json:"slotId"` // 0 = system, >0 = worker slot
	Level   string `json:"level"`
	Message string `json:"message"`
}

type AppConfig struct {
	OutputDir       string   `json:"outputDir"`
	PollIntervalSec int      `json:"pollIntervalSec"`
	Cookies         string   `json:"cookies"`
	Links           []string `json:"links"`
}

type Snapshot struct {
	OutputDir       string      `json:"outputDir"`
	PollIntervalSec int         `json:"pollIntervalSec"`
	HasCookies      bool        `json:"hasCookies"`
	CookieCount     int         `json:"cookieCount"`
	Cookies         string      `json:"cookies"`
	MaxSlots        int         `json:"maxSlots"`
	Slots           []SlotState `json:"slots"`
	Logs            []LogEntry  `json:"logs"`
}

type Manager struct {
	mu         sync.RWMutex
	cfg        AppConfig
	configPath string
	nextSlotID int
	slots      []*SlotState
	cancels    map[int]context.CancelFunc
	logs       []LogEntry
}

func NewManager() *Manager {
	m := &Manager{
		configPath: getConfigFilePath(),
		nextSlotID: 1,
		cancels:    make(map[int]context.CancelFunc),
		cfg: AppConfig{
			OutputDir:       defaultDownloadDir(),
			PollIntervalSec: 60,
			Links:           make([]string, DefaultSlots),
		},
	}

	m.loadConfig()

	if len(m.cfg.Links) == 0 {
		m.cfg.Links = make([]string, DefaultSlots)
	}
	if len(m.cfg.Links) > MaxSlots {
		m.cfg.Links = m.cfg.Links[:MaxSlots]
	}

	for _, rawLink := range m.cfg.Links {
		slot := m.newSlotLocked(rawLink)
		m.slots = append(m.slots, slot)
	}

	m.addLogLocked(0, "info", fmt.Sprintf("QuotaPulse initialized with %d concurrent poller slots.", len(m.slots)))
	return m
}

func defaultDownloadDir() string {
	home, err := os.UserHomeDir()
	if err != nil || home == "" {
		return filepath.Join(".", "Downloads", "QuotaPulse")
	}
	return filepath.Join(home, "Downloads", "QuotaPulse")
}

func getConfigFilePath() string {
	appData, err := os.UserConfigDir()
	if err != nil || appData == "" {
		return "quotapulse_config.json"
	}
	dir := filepath.Join(appData, "QuotaPulse")
	_ = os.MkdirAll(dir, 0755)
	return filepath.Join(dir, "config.json")
}

func (m *Manager) loadConfig() {
	data, err := os.ReadFile(m.configPath)
	if err != nil {
		return
	}
	var loaded AppConfig
	if err := json.Unmarshal(data, &loaded); err == nil {
		if strings.TrimSpace(loaded.OutputDir) != "" {
			m.cfg.OutputDir = loaded.OutputDir
		}
		if loaded.PollIntervalSec >= 15 {
			m.cfg.PollIntervalSec = loaded.PollIntervalSec
		}
		m.cfg.Cookies = loaded.Cookies
		if len(loaded.Links) >= MinSlots {
			m.cfg.Links = loaded.Links
		}
	}
}

func (m *Manager) saveConfigLocked() {
	links := make([]string, len(m.slots))
	for i, s := range m.slots {
		links[i] = s.InputURL
	}
	m.cfg.Links = links
	data, err := json.MarshalIndent(m.cfg, "", "  ")
	if err == nil {
		_ = os.WriteFile(m.configPath, data, 0600)
	}
}

func (m *Manager) newSlotLocked(rawURL string) *SlotState {
	id := m.nextSlotID
	m.nextSlotID++
	trimmed := strings.TrimSpace(rawURL)

	s := &SlotState{
		ID:         id,
		InputURL:   trimmed,
		Status:     StatusIdle,
		StatusText: "Idle — Paste a link to begin",
	}

	if trimmed != "" {
		if parsed, err := providers.DetectAndParse(trimmed); err == nil {
			s.Provider = parsed.Provider
			s.ProviderLabel = parsed.ProviderLabel
			s.ResourceID = parsed.ResourceID
			s.StatusText = fmt.Sprintf("Ready (%s)", parsed.ProviderLabel)
		} else {
			s.Provider = parsed.Provider
			s.ProviderLabel = parsed.ProviderLabel
			s.Status = StatusError
			s.StatusText = err.Error()
		}
	}
	return s
}

func (m *Manager) findSlotLocked(slotID int) (*SlotState, int) {
	for idx, s := range m.slots {
		if s.ID == slotID {
			return s, idx
		}
	}
	return nil, -1
}

func (m *Manager) addLogLocked(slotID int, level, msg string) {
	entry := LogEntry{
		Time:    time.Now().Format("15:04:05"),
		SlotID:  slotID,
		Level:   level,
		Message: msg,
	}
	m.logs = append(m.logs, entry)
	if len(m.logs) > 250 {
		m.logs = m.logs[len(m.logs)-250:]
	}
}

func (m *Manager) GetSnapshot(includeCookies bool) Snapshot {
	m.mu.RLock()
	defer m.mu.RUnlock()

	cookieCount := providers.CountUniqueCookies(m.cfg.Cookies)
	slotsCopy := make([]SlotState, len(m.slots))
	for i, s := range m.slots {
		slotsCopy[i] = *s
	}
	logsCopy := make([]LogEntry, len(m.logs))
	copy(logsCopy, m.logs)

	snap := Snapshot{
		OutputDir:       m.cfg.OutputDir,
		PollIntervalSec: m.cfg.PollIntervalSec,
		HasCookies:      cookieCount > 0,
		CookieCount:     cookieCount,
		MaxSlots:        MaxSlots,
		Slots:           slotsCopy,
		Logs:            logsCopy,
	}
	if includeCookies {
		snap.Cookies = m.cfg.Cookies
	}
	return snap
}

func (m *Manager) UpdateSettings(outputDir string, pollIntervalSec int, cookies string) error {
	m.mu.Lock()
	defer m.mu.Unlock()

	outputDir = strings.TrimSpace(outputDir)
	if outputDir == "" {
		return errors.New("output directory cannot be empty")
	}
	if pollIntervalSec < 15 {
		pollIntervalSec = 15
	}
	if err := os.MkdirAll(outputDir, 0755); err != nil {
		return fmt.Errorf("unable to create or access directory '%s': %w", outputDir, err)
	}

	m.cfg.OutputDir = outputDir
	m.cfg.PollIntervalSec = pollIntervalSec
	m.cfg.Cookies = strings.TrimSpace(cookies)
	m.saveConfigLocked()

	cookieCnt := providers.CountUniqueCookies(m.cfg.Cookies)
	m.addLogLocked(0, "info", fmt.Sprintf("Settings saved: Poll every %ds (+jitter) | Output: %s | Cookies: %d", pollIntervalSec, outputDir, cookieCnt))
	return nil
}

// AddSlot dynamically adds a new concurrent poller slot.
func (m *Manager) AddSlot(initialURL string) (*SlotState, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	if len(m.slots) >= MaxSlots {
		return nil, fmt.Errorf("maximum of %d concurrent pollers reached", MaxSlots)
	}

	slot := m.newSlotLocked(initialURL)
	m.slots = append(m.slots, slot)
	m.saveConfigLocked()
	m.addLogLocked(0, "info", fmt.Sprintf("Added poller slot #%d (total active slots: %d).", len(m.slots), len(m.slots)))

	cp := *slot
	return &cp, nil
}

// RemoveSlot stops and removes a poller slot by its unique ID.
func (m *Manager) RemoveSlot(slotID int) error {
	m.mu.Lock()
	if len(m.slots) <= MinSlots {
		m.mu.Unlock()
		return errors.New("at least 1 poller slot must remain")
	}

	slot, idx := m.findSlotLocked(slotID)
	if slot == nil {
		m.mu.Unlock()
		return errors.New("poller slot not found")
	}

	cancel := m.cancels[slotID]
	delete(m.cancels, slotID)
	m.slots = append(m.slots[:idx], m.slots[idx+1:]...)
	m.saveConfigLocked()
	m.addLogLocked(0, "info", fmt.Sprintf("Removed poller slot (remaining slots: %d).", len(m.slots)))
	m.mu.Unlock()

	if cancel != nil {
		cancel()
	}
	return nil
}

// BulkImport populates empty slots first and dynamically adds new slots for remaining URLs.
func (m *Manager) BulkImport(rawLines []string) int {
	m.mu.Lock()
	defer m.mu.Unlock()

	imported := 0
	for _, line := range rawLines {
		u := strings.TrimSpace(line)
		if u == "" {
			continue
		}
		// Find first idle empty slot
		placed := false
		for _, s := range m.slots {
			if !s.Running && strings.TrimSpace(s.InputURL) == "" {
				m.applyURLToSlotLocked(s, u)
				placed = true
				imported++
				break
			}
		}
		if !placed && len(m.slots) < MaxSlots {
			slot := m.newSlotLocked(u)
			m.slots = append(m.slots, slot)
			imported++
		}
	}
	if imported > 0 {
		m.saveConfigLocked()
		m.addLogLocked(0, "info", fmt.Sprintf("Bulk-imported %d link(s) across %d poller slots.", imported, len(m.slots)))
	}
	return imported
}

func (m *Manager) applyURLToSlotLocked(s *SlotState, rawURL string) error {
	trimmed := strings.TrimSpace(rawURL)
	s.InputURL = trimmed
	s.NextRetryUnix = 0
	s.SpeedBPS = 0

	if trimmed == "" {
		s.Provider = ""
		s.ProviderLabel = ""
		s.ResourceID = ""
		s.FileName = ""
		s.Status = StatusIdle
		s.StatusText = "Idle — Paste a link to begin"
		return nil
	}

	parsed, err := providers.DetectAndParse(trimmed)
	s.Provider = parsed.Provider
	s.ProviderLabel = parsed.ProviderLabel
	if err != nil {
		s.ResourceID = ""
		s.Status = StatusError
		s.StatusText = err.Error()
		return err
	}

	s.ResourceID = parsed.ResourceID
	s.Status = StatusIdle
	s.StatusText = fmt.Sprintf("Ready (%s)", parsed.ProviderLabel)
	return nil
}

func (m *Manager) UpdateSlotURL(slotID int, rawURL string) (providers.ParsedLink, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	slot, _ := m.findSlotLocked(slotID)
	if slot == nil {
		return providers.ParsedLink{}, errors.New("poller slot not found")
	}
	if slot.Running {
		return providers.ParsedLink{}, errors.New("stop this poller before editing its URL")
	}

	err := m.applyURLToSlotLocked(slot, rawURL)
	m.saveConfigLocked()
	if err != nil {
		return providers.ParsedLink{}, err
	}
	return providers.ParsedLink{
		Provider:      slot.Provider,
		ProviderLabel: slot.ProviderLabel,
		ResourceID:    slot.ResourceID,
		OriginalURL:   slot.InputURL,
	}, nil
}

func (m *Manager) StartSlot(slotID int, rawURL string, initialDelay time.Duration) error {
	m.mu.Lock()
	slot, displayIdx := m.findSlotLocked(slotID)
	if slot == nil {
		m.mu.Unlock()
		return errors.New("poller slot not found")
	}
	if slot.Running {
		m.mu.Unlock()
		return nil
	}

	if strings.TrimSpace(rawURL) != "" {
		slot.InputURL = strings.TrimSpace(rawURL)
	}
	if slot.InputURL == "" {
		m.mu.Unlock()
		return errors.New("please paste a download URL first")
	}

	parsed, err := providers.DetectAndParse(slot.InputURL)
	slot.Provider = parsed.Provider
	slot.ProviderLabel = parsed.ProviderLabel
	if err != nil {
		slot.ResourceID = ""
		slot.Status = StatusError
		slot.StatusText = err.Error()
		m.addLogLocked(displayIdx+1, "error", err.Error())
		m.saveConfigLocked()
		m.mu.Unlock()
		return err
	}

	ctx, cancel := context.WithCancel(context.Background())
	m.cancels[slotID] = cancel
	slot.ResourceID = parsed.ResourceID
	slot.Running = true
	slot.Status = StatusChecking
	slot.StatusText = fmt.Sprintf("Starting %s poller...", parsed.ProviderLabel)
	slot.NextRetryUnix = 0
	slot.SpeedBPS = 0
	targetURL := slot.InputURL
	m.saveConfigLocked()
	m.addLogLocked(displayIdx+1, "info", fmt.Sprintf("Started polling [%s] (ID: %s)", parsed.ProviderLabel, parsed.ResourceID))
	m.mu.Unlock()

	go m.runWorker(ctx, slotID, targetURL, initialDelay)
	return nil
}

func (m *Manager) StopSlot(slotID int) {
	m.mu.Lock()
	slot, displayIdx := m.findSlotLocked(slotID)
	cancel := m.cancels[slotID]
	delete(m.cancels, slotID)
	if slot != nil {
		wasRunning := slot.Running
		slot.Running = false
		slot.NextRetryUnix = 0
		slot.SpeedBPS = 0
		if wasRunning {
			if slot.Status != StatusCompleted {
				slot.Status = StatusStopped
				slot.StatusText = "Paused by user"
			}
			m.addLogLocked(displayIdx+1, "warn", "Poller paused.")
		}
	}
	m.mu.Unlock()

	if cancel != nil {
		cancel()
	}
}

type SlotLinkInput struct {
	ID  int    `json:"id"`
	URL string `json:"url"`
}

func (m *Manager) StartAll(inputs []SlotLinkInput) int {
	urlByID := make(map[int]string, len(inputs))
	for _, in := range inputs {
		urlByID[in.ID] = strings.TrimSpace(in.URL)
	}

	m.mu.RLock()
	ids := make([]int, len(m.slots))
	for i, s := range m.slots {
		ids[i] = s.ID
	}
	m.mu.RUnlock()

	started := 0
	for _, id := range ids {
		candidateURL := urlByID[id]
		m.mu.RLock()
		slot, _ := m.findSlotLocked(id)
		if slot == nil {
			m.mu.RUnlock()
			continue
		}
		if candidateURL == "" {
			candidateURL = slot.InputURL
		}
		skip := candidateURL == "" || slot.Running || (slot.Status == StatusCompleted && slot.InputURL == candidateURL)
		m.mu.RUnlock()
		if skip {
			continue
		}

		delay := time.Duration(started) * 1100 * time.Millisecond
		if err := m.StartSlot(id, candidateURL, delay); err == nil {
			started++
		}
	}
	return started
}

func (m *Manager) StopAll() {
	m.mu.RLock()
	ids := make([]int, len(m.slots))
	for i, s := range m.slots {
		ids[i] = s.ID
	}
	m.mu.RUnlock()

	for _, id := range ids {
		m.StopSlot(id)
	}
}

func (m *Manager) runWorker(ctx context.Context, slotID int, targetURL string, initialDelay time.Duration) {
	if initialDelay > 0 {
		select {
		case <-ctx.Done():
			return
		case <-time.After(initialDelay):
		}
	}

	for {
		select {
		case <-ctx.Done():
			return
		default:
		}

		m.mu.Lock()
		slot, _ := m.findSlotLocked(slotID)
		if slot == nil {
			m.mu.Unlock()
			return
		}
		slot.Attempts++
		attemptNum := slot.Attempts
		provLabel := slot.ProviderLabel
		slot.Status = StatusChecking
		slot.StatusText = fmt.Sprintf("Checking %s quota (attempt #%d)...", provLabel, attemptNum)
		slot.NextRetryUnix = 0
		slot.LastChecked = time.Now().Format("15:04:05")
		outputDir := m.cfg.OutputDir
		cookies := m.cfg.Cookies
		pollSec := m.cfg.PollIntervalSec
		m.mu.Unlock()

		onDetectedName := func(name string) {
			if name == "" {
				return
			}
			m.mu.Lock()
			if s, _ := m.findSlotLocked(slotID); s != nil {
				s.FileName = name
			}
			m.mu.Unlock()
		}

		loggedDownloadStart := false
		onProgress := func(p providers.ProgressUpdate) {
			m.mu.Lock()
			s, idx := m.findSlotLocked(slotID)
			if s == nil {
				m.mu.Unlock()
				return
			}
			if p.FileName != "" {
				s.FileName = p.FileName
			}
			s.Status = StatusDownloading
			s.DownloadedBytes = p.DownloadedBytes
			s.TotalBytes = p.TotalBytes
			s.SpeedBPS = p.SpeedBPS
			if p.TotalBytes > 0 {
				pct := float64(p.DownloadedBytes) * 100 / float64(p.TotalBytes)
				s.StatusText = fmt.Sprintf("Downloading %.1f%%", pct)
			} else {
				s.StatusText = "Downloading..."
			}
			if !loggedDownloadStart {
				loggedDownloadStart = true
				if p.ResumedFrom > 0 {
					m.addLogLocked(idx+1, "success", fmt.Sprintf("QUOTA OPEN [%s]! Resuming '%s' from %.1f MB", s.ProviderLabel, p.FileName, float64(p.ResumedFrom)/(1024*1024)))
				} else {
					m.addLogLocked(idx+1, "success", fmt.Sprintf("QUOTA OPEN [%s]! Downloading '%s'", s.ProviderLabel, p.FileName))
				}
			}
			m.mu.Unlock()
		}

		res, err := providers.TryCheckAndDownload(ctx, targetURL, outputDir, cookies, onDetectedName, onProgress)
		if ctx.Err() != nil {
			return
		}

		if err == nil && res != nil {
			m.mu.Lock()
			if s, idx := m.findSlotLocked(slotID); s != nil {
				s.Running = false
				delete(m.cancels, slotID)
				s.Status = StatusCompleted
				s.FileName = res.FileName
				s.SavedPath = res.SavedPath
				s.DownloadedBytes = res.Size
				s.TotalBytes = res.Size
				s.SpeedBPS = 0
				s.StatusText = fmt.Sprintf("Completed! Saved as %s", res.FileName)
				m.addLogLocked(idx+1, "success", fmt.Sprintf("COMPLETED '%s' (%.2f MB) -> %s", res.FileName, float64(res.Size)/(1024*1024), res.SavedPath))
			}
			m.mu.Unlock()
			return
		}

		// Non-retryable errors stop the poller cleanly and notify the user
		if errors.Is(err, providers.ErrAuthRequired) ||
			errors.Is(err, providers.ErrNotFound) ||
			errors.Is(err, providers.ErrFolderUnsupported) ||
			errors.Is(err, providers.ErrInvalidLink) ||
			errors.Is(err, providers.ErrBotChallenge) {
			m.mu.Lock()
			if s, idx := m.findSlotLocked(slotID); s != nil {
				s.Running = false
				delete(m.cancels, slotID)
				s.Status = StatusError
				s.SpeedBPS = 0
				s.StatusText = err.Error()
				m.addLogLocked(idx+1, "error", fmt.Sprintf("Stopped [%s]: %s", s.ProviderLabel, err.Error()))
			}
			m.mu.Unlock()
			return
		}

		// Retryable error: Quota/Bandwidth Exceeded or transient stream interruption
		jitterSec := rand.Intn(9) // 0..8s jitter to avoid synchronized bursts
		waitDuration := time.Duration(pollSec+jitterSec) * time.Second
		nextUnix := time.Now().Add(waitDuration).Unix()

		m.mu.Lock()
		if s, idx := m.findSlotLocked(slotID); s != nil {
			s.Status = StatusWaiting
			s.SpeedBPS = 0
			s.NextRetryUnix = nextUnix
			if errors.Is(err, providers.ErrQuotaExceeded) {
				s.StatusText = fmt.Sprintf("Quota exceeded (#%d) — Retrying...", attemptNum)
				if attemptNum == 1 || attemptNum%5 == 0 {
					m.addLogLocked(idx+1, "warn", fmt.Sprintf("Attempt #%d [%s]: Quota/bandwidth still exhausted; next poll in %ds.", attemptNum, s.ProviderLabel, pollSec+jitterSec))
				}
			} else {
				s.StatusText = fmt.Sprintf("Transient error: %s — Retrying...", err.Error())
				m.addLogLocked(idx+1, "warn", fmt.Sprintf("Attempt #%d [%s] interrupted: %v (retrying in %ds)", attemptNum, s.ProviderLabel, err, pollSec+jitterSec))
			}
		}
		m.mu.Unlock()

		select {
		case <-ctx.Done():
			return
		case <-time.After(waitDuration):
		}
	}
}
