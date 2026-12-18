# Lab Checkout mobile companion

[Open the phone demo](https://anushareddy28.github.io/lab-checkout/) in Safari or Chrome. The linked phone demo uses the current React interface and starts with fictional records. The packaged Android/iOS companion source uses the same current dashboard and workflows. Changes stay in the current browser or app. The MERN project at the repository root is the version that stores shared records in MongoDB.

[Lab_Checkout_Mobile_Source.zip](Lab_Checkout_Mobile_Source.zip) contains the React demo, the Android Java and iOS Swift wrappers, and the build scripts. Extract the source archive to its own folder.

## Android

Install JDK 17 or newer, Android SDK Platform 36 and Build Tools 36.0.0. Set `ANDROID_HOME` if you use a custom SDK location.

```sh
npm install
bash mobile/scripts/build-android.sh
```

The script produces a debug-signed APK at `build/android/Lab_Checkout_Android.apk`.

## iOS Simulator

Install Xcode and an iOS Simulator runtime. Boot a simulator, then run:

```sh
npm install
bash mobile/scripts/build-ios-simulator.sh
xcrun simctl install booted build/ios/LabCheckout.app
```

The simulator binary uses the architecture of the Mac that built it. A physical iPhone build requires Apple development signing or TestFlight distribution.
