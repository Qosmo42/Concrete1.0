package main

import (
	"context"
	"crypto/subtle"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

const version = "1.0.0"

type Config struct {
	Host       string
	Port       int
	Dir        string
	Mode       string // both | http | webdav
	User       string
	Pass       string
	ReadOnly   bool
	ShowHidden bool
	CertFile   string
	KeyFile    string
	Daemon     bool
	Stop       bool
	Status     bool
	PIDFile    string
	LogFile    string
	ShowVer    bool
}

func main() {
	cfg := parseFlags()

	if cfg.ShowVer {
		fmt.Printf("quickshare v%s\n", version)
		return
	}

	rootDir, exePath, err := resolveRootDir(cfg.Dir)
	if err != nil {
		log.Fatalf("解析共享目录失败: %v", err)
	}

	pidFile := cfg.PIDFile
	if pidFile == "" {
		pidFile = filepath.Join(rootDir, ".quickshare.pid")
	}
	logFile := cfg.LogFile
	if logFile == "" {
		logFile = filepath.Join(rootDir, ".quickshare.log")
	}

	if cfg.Stop {
		if err := stopDaemon(pidFile); err != nil {
			fmt.Fprintf(os.Stderr, "错误: %v\n", err)
			os.Exit(1)
		}
		return
	}

	if cfg.Status {
		statusDaemon(pidFile, logFile)
		return
	}

	if cfg.Daemon && !isDaemonChild() {
		if err := startDaemon(pidFile, logFile); err != nil {
			fmt.Fprintf(os.Stderr, "错误: %v\n", err)
			os.Exit(1)
		}
		pid, _ := readRunningPID(pidFile)
		fmt.Printf("quickshare 已在后台启动 (PID: %d)\n", pid)
		printEndpoints(cfg, rootDir)
		fmt.Printf("  日志文件: %s\n", logFile)
		fmt.Printf("  停止服务: %s -stop\n", os.Args[0])
		return
	}

	// Build protected file set (never expose binary, pid, or log file)
	protected := map[string]bool{
		filepath.Clean(pidFile): true,
		filepath.Clean(logFile): true,
	}
	if exePath != "" {
		protected[filepath.Clean(exePath)] = true
	}

	handler := buildServerHandler(cfg, rootDir, protected)

	addr := fmt.Sprintf("%s:%d", cfg.Host, cfg.Port)
	srv := &http.Server{
		Addr:              addr,
		Handler:           handler,
		ReadHeaderTimeout: 30 * time.Second,
	}

	// Handle graceful shutdown
	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	go func() {
		sig := <-sigCh
		log.Printf("收到信号 %v，正在关闭服务...", sig)
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = srv.Shutdown(ctx)
		if isDaemonChild() {
			_ = os.Remove(pidFile)
		}
	}()

	printEndpoints(cfg, rootDir)

	var serveErr error
	if cfg.CertFile != "" && cfg.KeyFile != "" {
		serveErr = srv.ListenAndServeTLS(cfg.CertFile, cfg.KeyFile)
	} else {
		serveErr = srv.ListenAndServe()
	}
	if serveErr != nil && serveErr != http.ErrServerClosed {
		log.Fatalf("服务启动失败: %v", serveErr)
	}
	log.Println("服务已停止")
}

func parseFlags() Config {
	var cfg Config
	flag.StringVar(&cfg.Host, "host", "0.0.0.0", "监听地址")
	flag.IntVar(&cfg.Port, "p", 8080, "监听端口")
	flag.IntVar(&cfg.Port, "port", 8080, "监听端口 (同 -p)")
	flag.StringVar(&cfg.Dir, "dir", "", "共享目录 (默认使用程序所在目录)")
	flag.StringVar(&cfg.Mode, "mode", "both", "共享模式: both (HTTP+WebDAV), http, webdav")
	flag.StringVar(&cfg.User, "u", "", "Basic Auth 用户名 (留空则免密)")
	flag.StringVar(&cfg.Pass, "pass", "", "Basic Auth 密码")
	flag.BoolVar(&cfg.ReadOnly, "ro", false, "只读模式 (禁止上传/修改/删除)")
	flag.BoolVar(&cfg.ShowHidden, "show-hidden", false, "显示以 . 开头的隐藏文件")
	flag.StringVar(&cfg.CertFile, "cert", "", "HTTPS TLS 证书路径 (可选)")
	flag.StringVar(&cfg.KeyFile, "key", "", "HTTPS TLS 私钥路径 (可选)")
	flag.BoolVar(&cfg.Daemon, "d", false, "后台运行 (守护进程模式)")
	flag.BoolVar(&cfg.Daemon, "daemon", false, "后台运行 (同 -d)")
	flag.BoolVar(&cfg.Stop, "stop", false, "停止后台运行的实例")
	flag.BoolVar(&cfg.Status, "status", false, "查看后台运行状态")
	flag.StringVar(&cfg.PIDFile, "pid", "", "自定义 PID 文件路径")
	flag.StringVar(&cfg.LogFile, "log", "", "自定义日志文件路径")
	flag.BoolVar(&cfg.ShowVer, "version", false, "显示版本号")
	flag.Parse()

	cfg.Mode = strings.ToLower(strings.TrimSpace(cfg.Mode))
	if cfg.Mode != "both" && cfg.Mode != "http" && cfg.Mode != "webdav" {
		log.Fatalf("无效的 -mode 参数: %q (支持 both, http, webdav)", cfg.Mode)
	}
	return cfg
}

func resolveRootDir(flagDir string) (rootDir string, exePath string, err error) {
	if ep, e := os.Executable(); e == nil {
		if realPath, e2 := filepath.EvalSymlinks(ep); e2 == nil {
			exePath = realPath
		} else {
			exePath = ep
		}
	}

	if flagDir != "" {
		abs, err := filepath.Abs(flagDir)
		if err != nil {
			return "", exePath, err
		}
		return abs, exePath, verifyDir(abs)
	}

	// If running via `go run` (binary in temp build cache), default to current working dir
	if exePath != "" && !isGoRunBinary(exePath) {
		dir := filepath.Dir(exePath)
		return dir, exePath, verifyDir(dir)
	}

	cwd, err := os.Getwd()
	if err != nil {
		return "", exePath, err
	}
	return cwd, exePath, verifyDir(cwd)
}

func isGoRunBinary(exePath string) bool {
	return strings.Contains(exePath, "go-build") || strings.HasPrefix(exePath, os.TempDir())
}

func verifyDir(dir string) error {
	st, err := os.Stat(dir)
	if err != nil {
		return err
	}
	if !st.IsDir() {
		return fmt.Errorf("%s 不是一个有效目录", dir)
	}
	return nil
}

func buildServerHandler(cfg Config, rootDir string, protected map[string]bool) http.Handler {
	ui := &WebUIHandler{
		RootDir:    rootDir,
		ReadOnly:   cfg.ReadOnly,
		ShowHidden: cfg.ShowHidden,
		Mode:       cfg.Mode,
		Protected:  protected,
	}
	davRoot := NewWebDAVHandler(rootDir, "", cfg.ReadOnly, cfg.ShowHidden, protected)
	davPrefix := NewWebDAVHandler(rootDir, "/dav", cfg.ReadOnly, cfg.ShowHidden, protected)

	mux := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch cfg.Mode {
		case "http":
			ui.ServeHTTP(w, r)
		case "webdav":
			if r.URL.Path == "/dav" || strings.HasPrefix(r.URL.Path, "/dav/") {
				davPrefix.ServeHTTP(w, r)
			} else {
				davRoot.ServeHTTP(w, r)
			}
		default: // "both"
			if r.URL.Path == "/dav" || strings.HasPrefix(r.URL.Path, "/dav/") {
				davPrefix.ServeHTTP(w, r)
				return
			}
			if isWebDAVMethod(r.Method) {
				davRoot.ServeHTTP(w, r)
				return
			}
			ui.ServeHTTP(w, r)
		}
	})

	var h http.Handler = mux
	if cfg.User != "" || cfg.Pass != "" {
		h = basicAuthMiddleware(h, cfg.User, cfg.Pass)
	}
	h = loggingMiddleware(h)
	return h
}

func isWebDAVMethod(method string) bool {
	switch method {
	case "OPTIONS", "PROPFIND", "PROPPATCH", "MKCOL", "PUT", "DELETE", "MOVE", "COPY", "LOCK", "UNLOCK":
		return true
	default:
		return false
	}
}

func basicAuthMiddleware(next http.Handler, expectedUser, expectedPass string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, pass, ok := r.BasicAuth()
		userMatch := subtle.ConstantTimeCompare([]byte(user), []byte(expectedUser)) == 1
		passMatch := subtle.ConstantTimeCompare([]byte(pass), []byte(expectedPass)) == 1
		if !ok || !userMatch || !passMatch {
			w.Header().Set("WWW-Authenticate", `Basic realm="QuickShare"`)
			http.Error(w, "Unauthorized", http.StatusUnauthorized)
			return
		}
		next.ServeHTTP(w, r)
	})
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (sr *statusRecorder) WriteHeader(code int) {
	sr.status = code
	sr.ResponseWriter.WriteHeader(code)
}

func loggingMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(rec, r)
		log.Printf("%s %s %s -> %d (%v)", r.RemoteAddr, r.Method, r.URL.Path, rec.status, time.Since(start).Round(time.Millisecond))
	})
}

func printEndpoints(cfg Config, rootDir string) {
	scheme := "http"
	if cfg.CertFile != "" && cfg.KeyFile != "" {
		scheme = "https"
	}
	fmt.Printf("QuickShare v%s\n", version)
	fmt.Printf("  共享目录: %s\n", rootDir)
	fmt.Printf("  运行模式: %s", cfg.Mode)
	if cfg.ReadOnly {
		fmt.Print(" (只读)")
	}
	if cfg.User != "" || cfg.Pass != "" {
		fmt.Print(" (已开启认证)")
	}
	fmt.Println()

	hosts := []string{"127.0.0.1"}
	if cfg.Host == "0.0.0.0" || cfg.Host == "" || cfg.Host == "::" {
		hosts = append(hosts, localIPv4s()...)
	} else {
		hosts = []string{cfg.Host}
	}

	for _, ip := range hosts {
		base := fmt.Sprintf("%s://%s:%d", scheme, ip, cfg.Port)
		if cfg.Mode == "webdav" {
			fmt.Printf("  WebDAV : %s/  (或 %s/dav/)\n", base, base)
		} else if cfg.Mode == "http" {
			fmt.Printf("  HTTP   : %s/\n", base)
		} else {
			fmt.Printf("  HTTP   : %s/\n", base)
			fmt.Printf("  WebDAV : %s/dav/  (根路径 %s/ 也支持 WebDAV 客户端)\n", base, base)
		}
	}
}

func localIPv4s() []string {
	var ips []string
	ifaces, err := net.Interfaces()
	if err != nil {
		return ips
	}
	for _, iface := range ifaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, err := iface.Addrs()
		if err != nil {
			continue
		}
		for _, addr := range addrs {
			var ip net.IP
			switch v := addr.(type) {
			case *net.IPNet:
				ip = v.IP
			case *net.IPAddr:
				ip = v.IP
			}
			if ip == nil || ip.IsLoopback() {
				continue
			}
			if v4 := ip.To4(); v4 != nil {
				ips = append(ips, v4.String())
			}
		}
	}
	return ips
}
