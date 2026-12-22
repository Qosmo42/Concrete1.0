package main

import (
	"encoding/json"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"strings"
	"syscall"

	"github.com/dquang0504/quotapulse/internal/poller"
	"github.com/dquang0504/quotapulse/internal/ui"

	"github.com/jchv/go-webview2"
)

func main() {
	mgr := poller.NewManager()

	mux := http.NewServeMux()

	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write(ui.IndexHTML)
	})

	mux.HandleFunc("/logo.png", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("Cache-Control", "public, max-age=86400")
		_, _ = w.Write(ui.LogoPNG)
	})

	mux.HandleFunc("/api/state", func(w http.ResponseWriter, r *http.Request) {
		includeCookies := r.URL.Query().Get("cookies") == "1"
		writeJSON(w, http.StatusOK, mgr.GetSnapshot(includeCookies))
	})

	mux.HandleFunc("/api/settings", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeError(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		var req struct {
			OutputDir       string `json:"outputDir"`
			PollIntervalSec int    `json:"pollIntervalSec"`
			Cookies         string `json:"cookies"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if err := mgr.UpdateSettings(req.OutputDir, req.PollIntervalSec, req.Cookies); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	})

	mux.HandleFunc("/api/slot/add", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			URL string `json:"url"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		slot, err := mgr.AddSlot(req.URL)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "slot": slot})
	})

	mux.HandleFunc("/api/slot/remove", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			ID int `json:"id"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if err := mgr.RemoveSlot(req.ID); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	})

	mux.HandleFunc("/api/bulk-import", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			URLs []string `json:"urls"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		imported := mgr.BulkImport(req.URLs)
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "imported": imported})
	})

	mux.HandleFunc("/api/slot/url", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			ID  int    `json:"id"`
			URL string `json:"url"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		parsed, err := mgr.UpdateSlotURL(req.ID, req.URL)
		if err != nil {
			writeJSON(w, http.StatusOK, map[string]any{"ok": false, "error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "parsed": parsed})
	})

	mux.HandleFunc("/api/slot/start", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			ID  int    `json:"id"`
			URL string `json:"url"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if err := mgr.StartSlot(req.ID, req.URL, 0); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	})

	mux.HandleFunc("/api/slot/stop", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			ID int `json:"id"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		mgr.StopSlot(req.ID)
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	})

	mux.HandleFunc("/api/start-all", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Slots []poller.SlotLinkInput `json:"slots"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		started := mgr.StartAll(req.Slots)
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "started": started})
	})

	mux.HandleFunc("/api/stop-all", func(w http.ResponseWriter, r *http.Request) {
		mgr.StopAll()
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	})

	mux.HandleFunc("/api/open-folder", func(w http.ResponseWriter, r *http.Request) {
		snap := mgr.GetSnapshot(false)
		_ = os.MkdirAll(snap.OutputDir, 0755)
		cmd := exec.Command("explorer.exe", snap.OutputDir)
		_ = cmd.Start()
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	})

	mux.HandleFunc("/api/pick-folder", func(w http.ResponseWriter, r *http.Request) {
		path := openWindowsFolderDialog()
		writeJSON(w, http.StatusOK, map[string]any{"path": path})
	})

	mux.HandleFunc("/api/pick-cookie-file", func(w http.ResponseWriter, r *http.Request) {
		filePath := openWindowsFileDialog()
		if filePath == "" {
			writeJSON(w, http.StatusOK, map[string]any{"content": ""})
			return
		}
		data, err := os.ReadFile(filePath)
		if err != nil {
			writeError(w, http.StatusBadRequest, fmt.Sprintf("Failed to read cookie file: %v", err))
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"content": string(data)})
	})

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		log.Fatalf("Failed to start local UI listener: %v", err)
	}
	appURL := fmt.Sprintf("http://%s/", ln.Addr().String())

	go func() {
		_ = http.Serve(ln, mux)
	}()

	w := webview2.NewWithOptions(webview2.WebViewOptions{
		Debug:     false,
		AutoFocus: true,
		WindowOptions: webview2.WindowOptions{
			Title:  "QuotaPulse — Multi-Provider File Polling & Resumable Downloader",
			Width:  1080,
			Height: 780,
			IconId: 1,
			Center: true,
		},
	})
	if w != nil {
		defer func() {
			mgr.StopAll()
			w.Destroy()
		}()
		w.Navigate(appURL)
		w.Run()
		return
	}

	// Fallback: launch Edge in standalone application window mode
	edgeCmd := exec.Command(`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`, "--app="+appURL)
	if err := edgeCmd.Start(); err == nil {
		_ = edgeCmd.Wait()
		mgr.StopAll()
	}
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]any{"error": msg})
}

func openWindowsFolderDialog() string {
	script := `Add-Type -AssemblyName System.Windows.Forms; $f = New-Object System.Windows.Forms.FolderBrowserDialog; $f.Description = 'Select download output directory for QuotaPulse'; if ($f.ShowDialog() -eq 'OK') { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Write-Output $f.SelectedPath }`
	cmd := exec.Command("powershell.exe", "-NoProfile", "-Sta", "-Command", script)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	out, err := cmd.Output()
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(out))
}

func openWindowsFileDialog() string {
	script := `Add-Type -AssemblyName System.Windows.Forms; $f = New-Object System.Windows.Forms.OpenFileDialog; $f.Filter = 'Text/Cookie Files (*.txt)|*.txt|All Files (*.*)|*.*'; $f.Title = 'Select Netscape cookies.txt file'; if ($f.ShowDialog() -eq 'OK') { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Write-Output $f.FileName }`
	cmd := exec.Command("powershell.exe", "-NoProfile", "-Sta", "-Command", script)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	out, err := cmd.Output()
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(out))
}
