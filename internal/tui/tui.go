package tui

import (
	"encoding/json"
	"fmt"
	"strings"

	"github.com/NAXG/postshot/internal/engine"
	tea "github.com/charmbracelet/bubbletea"
	"github.com/charmbracelet/lipgloss"
)

type model struct {
	request, response                            string
	status, width, height, pane, reqOff, respOff int
}

func Run(res engine.Result) error {
	_, err := tea.NewProgram(model{request: res.Request, response: res.Response, status: res.Status}).Run()
	return err
}
func (m model) Init() tea.Cmd { return nil }
func (m model) Update(msg tea.Msg) (tea.Model, tea.Cmd) {
	switch x := msg.(type) {
	case tea.WindowSizeMsg:
		m.width, m.height = x.Width, x.Height
	case tea.KeyMsg:
		switch x.String() {
		case "q", "ctrl+c":
			return m, tea.Quit
		case "tab":
			m.pane = 1 - m.pane
		case "up":
			if m.pane == 0 && m.reqOff > 0 {
				m.reqOff--
			}
			if m.pane == 1 && m.respOff > 0 {
				m.respOff--
			}
		case "down":
			if m.pane == 0 {
				m.reqOff++
			} else {
				m.respOff++
			}
		case "pgup":
			if m.pane == 0 {
				m.reqOff -= m.height / 2
				if m.reqOff < 0 {
					m.reqOff = 0
				}
			} else {
				m.respOff -= m.height / 2
				if m.respOff < 0 {
					m.respOff = 0
				}
			}
		case "pgdown":
			if m.pane == 0 {
				m.reqOff += m.height / 2
			} else {
				m.respOff += m.height / 2
			}
		}
	}
	return m, nil
}
func (m model) View() string {
	if m.width == 0 {
		return "Loading..."
	}
	w := m.width/2 - 2
	h := m.height - 4
	if h < 5 {
		h = 5
	}
	return lipgloss.JoinHorizontal(lipgloss.Top, pane("请求包", m.request, m.reqOff, w, h, m.pane == 0), pane(fmt.Sprintf("响应包（%d）", m.status), m.response, m.respOff, w, h, m.pane == 1)) + "\n" + lipgloss.NewStyle().Foreground(lipgloss.Color("241")).Render("Tab 切换窗口  ↑/↓ 滚动  PgUp/PgDn 翻页  q 退出")
}
func pane(title, text string, off, width, height int, active bool) string {
	ls := formatHTTP(text, width-5)
	if off > len(ls)-1 {
		off = len(ls) - 1
	}
	if off < 0 {
		off = 0
	}
	end := off + height - 1
	if end > len(ls) {
		end = len(ls)
	}
	content := strings.Join(ls[off:end], "\n")
	style := lipgloss.NewStyle().Border(lipgloss.NormalBorder()).Padding(0, 1).Width(width).Height(height)
	if active {
		style = style.BorderForeground(lipgloss.Color("#2563eb"))
	}
	return style.Render(lipgloss.NewStyle().Bold(true).Foreground(lipgloss.Color("#6b7280")).Render(title) + "\n" + content)
}
func formatHTTP(raw string, max int) []string {
	raw = prettyJSON(raw)
	var out []string
	for _, source := range strings.Split(raw, "\n") {
		source = strings.TrimSuffix(source, "\r")
		if source == "" {
			out = append(out, "")
			continue
		}
		for _, part := range wrap(source, max) {
			n := fmt.Sprintf("%3d", len(out)+1)
			out = append(out, lipgloss.NewStyle().Foreground(lipgloss.Color("#9ca3af")).Render(n)+" "+colorLine(part, len(out) == 0))
		}
	}
	return out
}
func colorLine(line string, first bool) string {
	text := lipgloss.NewStyle().Foreground(lipgloss.Color("#1f2937"))
	if first {
		p := strings.SplitN(line, " ", 2)
		if len(p) == 2 {
			return lipgloss.NewStyle().Foreground(lipgloss.Color("#2563eb")).Render(p[0]) + " " + text.Render(p[1])
		}
		return text.Render(line)
	}
	if i := strings.IndexByte(line, ':'); i > 0 && !strings.HasPrefix(line, "[") {
		return lipgloss.NewStyle().Foreground(lipgloss.Color("#15803d")).Render(line[:i+1]) + text.Render(line[i+1:])
	}
	return text.Render(line)
}
func wrap(s string, w int) []string {
	r := []rune(s)
	if len(r) == 0 {
		return []string{""}
	}
	var out []string
	for len(r) > w {
		out = append(out, string(r[:w]))
		r = r[w:]
	}
	return append(out, string(r))
}
func prettyJSON(raw string) string {
	raw = strings.ReplaceAll(raw, "\r\n", "\n")
	p := strings.SplitN(raw, "\n\n", 2)
	if len(p) != 2 {
		return raw
	}
	var v interface{}
	if err := json.Unmarshal([]byte(strings.TrimSpace(p[1])), &v); err == nil && v != nil {
		b, e := json.MarshalIndent(v, "", "  ")
		if e == nil {
			return p[0] + "\n\n" + string(b)
		}
	}
	return raw
}
