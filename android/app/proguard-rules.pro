# 剥离 release 包的 verbose / debug 日志
-assumenosideeffects class android.util.Log {
    public static int v(...);
    public static int d(...);
}

# Kotlin & kotlinx.serialization
-keepattributes Signature
-keepattributes *Annotation*
-keepattributes EnclosingMethod
-keepclassmembers class kotlin.Metadata { *; }
-dontwarn kotlin.**

-keepattributes RuntimeVisibleAnnotations,AnnotationDefault
-keep,includedescriptorclasses class com.shxzhy.cast.data.**$$serializer { *; }
-keepclassmembers class com.shxzhy.cast.data.** {
    *** Companion;
}
-keepclasseswithmembers class com.shxzhy.cast.data.** {
    kotlinx.serialization.KSerializer serializer(...);
}

# WebRTC（包含 Chromium jni_zero 运行时）
-keep class org.webrtc.** { *; }
-dontwarn org.webrtc.**
-keep class org.jni_zero.** { *; }
-dontwarn org.jni_zero.**

# OkHttp
-dontwarn okhttp3.**
-dontwarn okio.**
-keep class okhttp3.** { *; }
-keep interface okhttp3.** { *; }

# ZXing & CameraX
-keep class com.google.zxing.** { *; }
-keep class androidx.camera.** { *; }
-dontwarn androidx.camera.**

# Android 组件
-keep public class * extends android.app.Service
-keep public class * extends android.content.BroadcastReceiver
