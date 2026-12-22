# Build environment for the Android app: JDK 17 + Android SDK command-line tools,
# platform 36 and build-tools 36.0.0 (what build.sh expects). No Gradle.
#
#   android-app/docker-build.sh        (builds this image the first time, then the APK)
FROM eclipse-temurin:17-jdk

ARG CMDLINE_TOOLS=11076708
ENV ANDROID_HOME=/opt/android-sdk
ENV PATH=$ANDROID_HOME/cmdline-tools/latest/bin:$PATH

RUN apt-get update \
 && apt-get install -y --no-install-recommends unzip zip wget ca-certificates \
 && rm -rf /var/lib/apt/lists/*

RUN mkdir -p $ANDROID_HOME/cmdline-tools \
 && wget -q -O /tmp/tools.zip https://dl.google.com/android/repository/commandlinetools-linux-${CMDLINE_TOOLS}_latest.zip \
 && unzip -q /tmp/tools.zip -d $ANDROID_HOME/cmdline-tools \
 && mv $ANDROID_HOME/cmdline-tools/cmdline-tools $ANDROID_HOME/cmdline-tools/latest \
 && rm /tmp/tools.zip \
 && yes | sdkmanager --licenses >/dev/null \
 && sdkmanager --install "platforms;android-36" "build-tools;36.0.0" >/dev/null \
 && chmod -R a+rX $ANDROID_HOME

WORKDIR /src
