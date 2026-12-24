import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:uuid/uuid.dart';

import '../config/app_config.dart';
import '../models/appointment.dart';
import '../models/clinic_state.dart';

class ClinicApiException implements Exception {
  const ClinicApiException({
    required this.code,
    required this.message,
    this.serverTime,
  });

  final String code;
  final String message;
  final String? serverTime;

  bool get isRetryable =>
      code == 'LOCK_TIMEOUT' ||
      code == 'NETWORK_TIMEOUT' ||
      code == 'NETWORK_ERROR';

  @override
  String toString() => 'ClinicApiException($code): $message';
}

class ApiResponseEnvelope {
  const ApiResponseEnvelope({
    required this.data,
    required this.serverTime,
  });

  final Map<String, dynamic> data;
  final String serverTime;
}

class ApiService {
  ApiService({http.Client? client}) : _client = client ?? http.Client();

  final http.Client _client;
  final Uuid _uuid = const Uuid();

  String generateRequestId() => _uuid.v4();

  void _assertConfigured() {
    if (!AppConfig.isConfigured) {
      throw const ClinicApiException(
        code: 'CLIENT_MISCONFIGURED',
        message:
            'Missing GAS_URL or API_KEY. Launch with --dart-define=GAS_URL=... --dart-define=API_KEY=...',
      );
    }
  }

  Future<ClinicState> getState({String? date}) async {
    _assertConfigured();
    final baseUri = Uri.parse(AppConfig.gasUrl.trim());
    final queryParams = Map<String, String>.from(baseUri.queryParameters);
    queryParams['action'] = 'getState';
    queryParams['apiKey'] = AppConfig.apiKey.trim();
    if (date != null && date.trim().isNotEmpty) {
      queryParams['date'] = date.trim();
    }

    final uri = baseUri.replace(queryParameters: queryParams);
    final envelope = await _sendWithRedirects(
      method: 'GET',
      uri: uri,
    );
    return ClinicState.fromJson(
      envelope.data,
      serverTime: envelope.serverTime,
    );
  }

  Future<ApiResponseEnvelope> addPatient({
    required String actorId,
    required String patientName,
    required String phone,
    required AppointmentPriority priority,
    String notes = '',
    String preferredDoctorId = '',
    String? requestId,
  }) async {
    final idempotencyKey =
        (requestId != null && requestId.isNotEmpty) ? requestId : _uuid.v4();

    final payload = <String, dynamic>{
      'actorId': actorId,
      'patientName': patientName.trim(),
      'phone': phone.trim(),
      'priority': priority.wireValue,
      'notes': notes.trim(),
      'preferredDoctorId': preferredDoctorId.trim(),
      'requestId': idempotencyKey,
    };

    try {
      return await _postAction('addPatient', payload);
    } on ClinicApiException catch (e) {
      if (!e.isRetryable) rethrow;
      await Future<void>.delayed(const Duration(milliseconds: 900));
      return _postAction('addPatient', payload);
    }
  }

  Future<ApiResponseEnvelope> completeSlot({
    required String actorId,
    required String doctorId,
    String notes = '',
  }) {
    return _postAction('completeSlot', {
      'actorId': actorId,
      'doctorId': doctorId,
      'notes': notes.trim(),
    });
  }

  Future<ApiResponseEnvelope> updateDoctorStatus({
    required String actorId,
    required String doctorId,
    required String status,
  }) {
    return _postAction('updateDoctorStatus', {
      'actorId': actorId,
      'doctorId': doctorId,
      'status': status,
    });
  }

  Future<ApiResponseEnvelope> updateAppointmentStatus({
    required String actorId,
    required String appointmentId,
    required String status,
    String? date,
  }) {
    return _postAction('updateAppointmentStatus', {
      'actorId': actorId,
      'appointmentId': appointmentId,
      'status': status,
      if (date != null && date.isNotEmpty) 'date': date,
    });
  }

  Future<ApiResponseEnvelope> manageDoctor({
    required String actorId,
    required String mode,
    String? doctorId,
    required String name,
    required String specialty,
    required String cabinNo,
    String? status,
  }) {
    return _postAction('manageDoctor', {
      'actorId': actorId,
      'mode': mode,
      if (doctorId != null && doctorId.isNotEmpty) 'doctorId': doctorId,
      'name': name.trim(),
      'specialty': specialty.trim(),
      'cabinNo': cabinNo.trim(),
      if (status != null && status.isNotEmpty) 'status': status,
    });
  }

  Future<ApiResponseEnvelope> _postAction(
    String action,
    Map<String, dynamic> payload,
  ) {
    _assertConfigured();
    final uri = Uri.parse(AppConfig.gasUrl.trim());
    final body = jsonEncode({
      'action': action,
      'apiKey': AppConfig.apiKey.trim(),
      ...payload,
    });

    return _sendWithRedirects(
      method: 'POST',
      uri: uri,
      body: body,
    );
  }

  /// Sends GET or text/plain POST requests with explicit 302 redirect handling
  /// required by Google Apps Script web app endpoints.
  Future<ApiResponseEnvelope> _sendWithRedirects({
    required String method,
    required Uri uri,
    String? body,
  }) async {
    try {
      var currentUri = uri;
      var currentMethod = method;
      var currentBody = body;

      http.Response? finalResponse;

      for (var hop = 0; hop < 5; hop++) {
        final request = http.Request(currentMethod, currentUri)
          ..followRedirects = false;

        if (currentMethod == 'POST') {
          request.headers['Content-Type'] = 'text/plain; charset=utf-8';
          if (currentBody != null) {
            request.body = currentBody;
          }
        }

        final streamed = await _client
            .send(request)
            .timeout(AppConfig.requestTimeout);
        final response = await http.Response.fromStream(streamed)
            .timeout(AppConfig.requestTimeout);

        final isRedirect = response.statusCode == 301 ||
            response.statusCode == 302 ||
            response.statusCode == 303 ||
            response.statusCode == 307 ||
            response.statusCode == 308;

        if (isRedirect) {
          final location = response.headers['location'];
          if (location == null || location.isEmpty) {
            finalResponse = response;
            break;
          }
          currentUri = currentUri.resolve(location);
          if (response.statusCode == 301 ||
              response.statusCode == 302 ||
              response.statusCode == 303) {
            currentMethod = 'GET';
            currentBody = null;
          }
          continue;
        }

        finalResponse = response;
        break;
      }

      if (finalResponse == null) {
        throw const ClinicApiException(
          code: 'REDIRECT_LIMIT',
          message: 'Too many redirects from clinic server.',
        );
      }

      return _parseEnvelope(finalResponse);
    } on ClinicApiException {
      rethrow;
    } on TimeoutException {
      throw const ClinicApiException(
        code: 'NETWORK_TIMEOUT',
        message: 'Request timed out after 15 seconds. Check clinic Wi-Fi.',
      );
    } on SocketException {
      throw const ClinicApiException(
        code: 'NETWORK_ERROR',
        message: 'No network connection to clinic backend.',
      );
    } on http.ClientException catch (e) {
      throw ClinicApiException(
        code: 'NETWORK_ERROR',
        message: 'Network error: ${e.message}',
      );
    } catch (e) {
      throw ClinicApiException(
        code: 'UNKNOWN_ERROR',
        message: e.toString(),
      );
    }
  }

  ApiResponseEnvelope _parseEnvelope(http.Response response) {
    dynamic decoded;
    try {
      decoded = jsonDecode(response.body);
    } catch (_) {
      throw ClinicApiException(
        code: 'INVALID_RESPONSE',
        message:
            'Server returned non-JSON response (HTTP ${response.statusCode}).',
      );
    }

    if (decoded is! Map<String, dynamic> || decoded['success'] is! bool) {
      throw const ClinicApiException(
        code: 'INVALID_ENVELOPE',
        message: 'Response does not match clinic API envelope.',
      );
    }

    final serverTime = (decoded['serverTime'] ?? '').toString();
    if (decoded['success'] != true) {
      final errObj = decoded['error'];
      final errCode = errObj is Map<String, dynamic>
          ? (errObj['code'] ?? 'API_ERROR').toString()
          : 'API_ERROR';
      final errMessage = errObj is Map<String, dynamic>
          ? (errObj['message'] ?? 'Operation failed.').toString()
          : 'Operation failed.';
      throw ClinicApiException(
        code: errCode,
        message: errMessage,
        serverTime: serverTime,
      );
    }

    final rawData = decoded['data'];
    return ApiResponseEnvelope(
      data: rawData is Map<String, dynamic> ? rawData : <String, dynamic>{},
      serverTime: serverTime,
    );
  }

  void dispose() {
    _client.close();
  }
}
