package com.shxzhy.cast.data

import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit

// 共享单例 OkHttpClient，复用连接池与线程池，避免按会话重复创建
object HttpClients {
    private const val CONNECT_TIMEOUT_SEC = 10L
    private const val READ_TIMEOUT_SEC = 10L
    private const val DOWNLOAD_READ_TIMEOUT_SEC = 300L
    private const val WS_PING_INTERVAL_SEC = 25L

    val http: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(CONNECT_TIMEOUT_SEC, TimeUnit.SECONDS)
            .readTimeout(READ_TIMEOUT_SEC, TimeUnit.SECONDS)
            .build()
    }

    val download: OkHttpClient by lazy {
        http.newBuilder()
            .readTimeout(DOWNLOAD_READ_TIMEOUT_SEC, TimeUnit.SECONDS)
            .build()
    }

    val webSocket: OkHttpClient by lazy {
        http.newBuilder()
            .readTimeout(0, TimeUnit.MILLISECONDS)
            .pingInterval(WS_PING_INTERVAL_SEC, TimeUnit.SECONDS)
            .build()
    }
}
