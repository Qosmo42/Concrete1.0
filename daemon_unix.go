//go:build unix

package main

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"
)

const daemonEnvKey = "QUICKSHARE_DAEMON_CHILD"

func isDaemonChild() bool {
	return os.Getenv(daemonEnvKey) == "1"
}

func startDaemon(pidFile, logFile string) error {
	// Check if already running
	if pid, alive := readRunningPID(pidFile); alive {
		return fmt.Errorf("quickshare 已在后台运行 (PID: %d)，如需重启请先执行 -stop", pid)
	}

	exePath, err := os.Executable()
	if err != nil {
		return fmt.Errorf("获取当前程序路径失败: %w", err)
	}

	if err := os.MkdirAll(filepath.Dir(logFile), 0o755); err != nil {
		return fmt.Errorf("创建日志目录失败: %w", err)
	}
	if err := os.MkdirAll(filepath.Dir(pidFile), 0o755); err != nil {
		return fmt.Errorf("创建 PID 目录失败: %w", err)
	}

	logF, err := os.OpenFile(logFile, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		return fmt.Errorf("打开日志文件失败: %w", err)
	}
	defer logF.Close()

	devNull, err := os.OpenFile(os.DevNull, os.O_RDONLY, 0)
	if err != nil {
		return fmt.Errorf("打开 /dev/null 失败: %w", err)
	}
	defer devNull.Close()

	// Filter out -d / --daemon from child args
	childArgs := filterDaemonArgs(os.Args[1:])

	cmd := exec.Command(exePath, childArgs...)
	cmd.Stdin = devNull
	cmd.Stdout = logF
	cmd.Stderr = logF
	cmd.Env = append(os.Environ(), daemonEnvKey+"=1")
	cmd.SysProcAttr = &syscall.SysProcAttr{
		Setsid: true,
	}

	if err := cmd.Start(); err != nil {
		return fmt.Errorf("后台启动失败: %w", err)
	}

	pid := cmd.Process.Pid
	if err := os.WriteFile(pidFile, []byte(strconv.Itoa(pid)+"\n"), 0o644); err != nil {
		_ = cmd.Process.Kill()
		return fmt.Errorf("写入 PID 文件失败: %w", err)
	}

	// Wait briefly to detect immediate startup failure (e.g., port conflict)
	done := make(chan error, 1)
	go func() {
		done <- cmd.Wait()
	}()

	select {
	case err := <-done:
		_ = os.Remove(pidFile)
		tail := readLogTail(logFile, 10)
		if tail != "" {
			return fmt.Errorf("后台进程启动后立即退出 (%v):\n%s", err, tail)
		}
		return fmt.Errorf("后台进程启动后立即退出: %v", err)
	case <-time.After(400 * time.Millisecond):
		// Process is alive and running in background
		return nil
	}
}

func stopDaemon(pidFile string) error {
	pid, alive := readRunningPID(pidFile)
	if !alive {
		_ = os.Remove(pidFile)
		return errors.New("未发现正在运行的后台实例")
	}

	proc, err := os.FindProcess(pid)
	if err != nil {
		return fmt.Errorf("查找进程 %d 失败: %w", pid, err)
	}

	if err := proc.Signal(syscall.SIGTERM); err != nil {
		return fmt.Errorf("发送停止信号失败 (PID %d): %w", pid, err)
	}

	// Wait up to 5 seconds for graceful shutdown
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		if !isProcessAlive(pid) {
			_ = os.Remove(pidFile)
			fmt.Printf("已停止 quickshare 后台进程 (PID: %d)\n", pid)
			return nil
		}
		time.Sleep(100 * time.Millisecond)
	}

	// Force kill if still alive
	_ = proc.Signal(syscall.SIGKILL)
	_ = os.Remove(pidFile)
	fmt.Printf("已强制停止 quickshare 后台进程 (PID: %d)\n", pid)
	return nil
}

func statusDaemon(pidFile, logFile string) {
	pid, alive := readRunningPID(pidFile)
	if alive {
		fmt.Printf("状态: 运行中 (PID: %d)\n", pid)
		fmt.Printf("PID 文件: %s\n", pidFile)
		fmt.Printf("日志文件: %s\n", logFile)
		return
	}
	fmt.Println("状态: 未运行")
}

func readRunningPID(pidFile string) (int, bool) {
	data, err := os.ReadFile(pidFile)
	if err != nil {
		return 0, false
	}
	pid, err := strconv.Atoi(strings.TrimSpace(string(data)))
	if err != nil || pid <= 0 {
		return 0, false
	}
	return pid, isProcessAlive(pid)
}

func isProcessAlive(pid int) bool {
	err := syscall.Kill(pid, 0)
	return err == nil || errors.Is(err, syscall.EPERM)
}

func filterDaemonArgs(args []string) []string {
	out := make([]string, 0, len(args))
	for _, a := range args {
		if a == "-d" || a == "--d" || a == "-daemon" || a == "--daemon" ||
			a == "-d=true" || a == "--daemon=true" || a == "-daemon=true" {
			continue
		}
		out = append(out, a)
	}
	return out
}

func readLogTail(logFile string, maxLines int) string {
	data, err := os.ReadFile(logFile)
	if err != nil {
		return ""
	}
	lines := strings.Split(strings.TrimSpace(string(data)), "\n")
	if len(lines) > maxLines {
		lines = lines[len(lines)-maxLines:]
	}
	return strings.Join(lines, "\n")
}
