package admin

import (
	"net/http"
	"runtime"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/SHXZ-OSS/Cast/services/cast"
	"github.com/SHXZ-OSS/Cast/utils"
)

var startTime = time.Now()

type goMemStats struct {
	HeapAllocMB  float64 `json:"heap_alloc_mb"`
	HeapSysMB    float64 `json:"heap_sys_mb"`
	HeapInuseMB  float64 `json:"heap_inuse_mb"`
	HeapIdleMB   float64 `json:"heap_idle_mb"`
	StackInuseMB float64 `json:"stack_inuse_mb"`
	SysMB        float64 `json:"sys_mb"`
	HeapObjects  uint64  `json:"heap_objects"`
	TotalAllocMB float64 `json:"total_alloc_mb"`
}

type gcStats struct {
	NumGC         uint32  `json:"num_gc"`
	LastGC        string  `json:"last_gc"`
	LastPauseMS   float64 `json:"last_pause_ms"`
	GCCPUFraction float64 `json:"gc_cpu_fraction"`
	NextGCMB      float64 `json:"next_gc_mb"`
}

// GetStatus 返回 Go 运行时详细指标与当前在线接收端精简列表
func GetStatus(c *gin.Context) {
	var ms runtime.MemStats
	runtime.ReadMemStats(&ms)
	toMB := func(v uint64) float64 { return float64(v) / 1024 / 1024 }

	lastGC := ""
	lastPauseMS := 0.0
	if ms.LastGC > 0 {
		lastGC = time.Unix(0, int64(ms.LastGC)).Format(time.RFC3339)
		lastPauseMS = float64(ms.PauseNs[(ms.NumGC+255)%256]) / 1e6
	}

	utils.RespondOK(c, gin.H{
		"uptime_sec": int64(time.Since(startTime).Seconds()),
		"go_version": runtime.Version(),
		"os":         runtime.GOOS,
		"arch":       runtime.GOARCH,
		"num_cpu":    runtime.NumCPU(),
		"goroutines": runtime.NumGoroutine(),
		"go_memory": goMemStats{
			HeapAllocMB:  toMB(ms.HeapAlloc),
			HeapSysMB:    toMB(ms.HeapSys),
			HeapInuseMB:  toMB(ms.HeapInuse),
			HeapIdleMB:   toMB(ms.HeapIdle),
			StackInuseMB: toMB(ms.StackInuse),
			SysMB:        toMB(ms.Sys),
			HeapObjects:  ms.HeapObjects,
			TotalAllocMB: toMB(ms.TotalAlloc),
		},
		"gc": gcStats{
			NumGC:         ms.NumGC,
			LastGC:        lastGC,
			LastPauseMS:   lastPauseMS,
			GCCPUFraction: ms.GCCPUFraction,
			NextGCMB:      toMB(ms.NextGC),
		},
		"rooms": cast.Global.ListRooms(),
	})
}

// GetRoomDetail 返回单个在线接收端房间的完整服务端状态
func GetRoomDetail(c *gin.Context) {
	code := c.Param("code")
	detail, ok := cast.Global.GetRoomDetail(code)
	if !ok {
		utils.RespondError(c, utils.NewError(http.StatusNotFound, "接收端已离线或不存在"))
		return
	}
	utils.RespondOK(c, detail)
}

// GetGoroutineTrace 返回当前 Go 协程调用栈快照
func GetGoroutineTrace(c *gin.Context) {
	buf := make([]byte, 1<<20)
	for {
		n := runtime.Stack(buf, true)
		if n < len(buf) {
			utils.RespondOK(c, gin.H{"trace": string(buf[:n])})
			return
		}
		if len(buf) >= 32<<20 {
			utils.RespondOK(c, gin.H{"trace": string(buf[:n]) + "\n[trace truncated at 32MB]"})
			return
		}
		buf = make([]byte, len(buf)*2)
	}
}
