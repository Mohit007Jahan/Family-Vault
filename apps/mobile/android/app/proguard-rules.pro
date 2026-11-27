# FamilyVault ProGuard / R8 Rules for React Native and Native Modules

-keep class com.facebook.react.** { *; }
-keep class com.familyvault.** { *; }
-keepclassmembers class * { @com.facebook.react.bridge.ReactMethod *; }
-keep class com.facebook.hermes.unicode.** { *; }
-keep class com.facebook.jni.** { *; }
-dontwarn com.facebook.**

# Keep Biometric and AndroidX support classes
-keep class androidx.biometric.** { *; }
-dontwarn androidx.biometric.**
