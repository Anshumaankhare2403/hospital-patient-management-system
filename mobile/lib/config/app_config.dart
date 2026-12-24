class AppConfig {
  AppConfig._();

  /// Passed at build/run time via:
  /// flutter run --dart-define=GAS_URL=https://script.google.com/macros/s/.../exec \
  ///             --dart-define=API_KEY=your_secret_api_key \
  ///             --dart-define=CLINIC_NAME="Vasudev Multispeciality Hospital"
  static const String gasUrl = String.fromEnvironment(
    'GAS_URL',
    defaultValue: '',
  );

  static const String apiKey = String.fromEnvironment(
    'API_KEY',
    defaultValue: '',
  );

  static const String clinicName = String.fromEnvironment(
    'CLINIC_NAME',
    defaultValue: 'Vasudev Multispeciality Hospital',
  );

  static const Duration requestTimeout = Duration(seconds: 15);
  static const Duration pollingInterval = Duration(seconds: 7);
  static const Duration maxBackoff = Duration(seconds: 60);

  static bool get isConfigured =>
      gasUrl.trim().isNotEmpty &&
      apiKey.trim().isNotEmpty &&
      !gasUrl.contains('YOUR_DEPLOYMENT_ID');
}
