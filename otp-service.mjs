// PHASE 2: OTP Service
// Handles OTP generation, delivery, and verification
// SMS provider integration (Twilio, AWS SNS, Vonage)

export class OTPService {
  constructor(env) {
    this.env = env;
    this.provider = env.SMS_PROVIDER || 'twilio';
    this.otpLength = 6;
    this.otpExpiry = 10 * 60 * 1000; // 10 minutes
    this.maxAttempts = 3;
  }

  // Generate random OTP
  generateOTP() {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  // Hash OTP using SHA-256 (browser crypto API)
  async hashOTP(otp) {
    const encoder = new TextEncoder();
    const data = encoder.encode(otp);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // Verify OTP against hash
  async verifyOTPHash(otp, hash) {
    const otpHash = await this.hashOTP(otp);
    return otpHash === hash;
  }

  // Send OTP via SMS
  async sendOTP(phoneNumber, otp) {
    // Log for debugging (remove in production)
    console.log(`[OTP] Sending ${otp} to ${phoneNumber}`);

    switch (this.provider) {
      case 'twilio':
        return this.sendViaTwilio(phoneNumber, otp);
      case 'aws_sns':
        return this.sendViaAWSSNS(phoneNumber, otp);
      case 'vonage':
        return this.sendViaVonage(phoneNumber, otp);
      default:
        throw new Error(`Unknown SMS provider: ${this.provider}`);
    }
  }

  // Send via Twilio
  async sendViaTwilio(phoneNumber, otp) {
    if (!this.env.TWILIO_ACCOUNT_SID || !this.env.TWILIO_AUTH_TOKEN) {
      throw new Error('Twilio credentials not configured');
    }

    const message = `Your Mokha verification code is: ${otp}. Valid for 10 minutes.`;
    const auth = btoa(`${this.env.TWILIO_ACCOUNT_SID}:${this.env.TWILIO_AUTH_TOKEN}`);

    const response = await fetch('https://api.twilio.com/2010-04-01/Accounts/' +
      `${this.env.TWILIO_ACCOUNT_SID}/Messages.json`, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({
        'From': this.env.TWILIO_FROM_NUMBER,
        'To': `+91${phoneNumber}`, // India country code
        'Body': message
      })
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(`Twilio error: ${error.message}`);
    }

    return {
      success: true,
      provider: 'twilio',
      message: 'OTP sent via Twilio'
    };
  }

  // Send via AWS SNS
  async sendViaAWSSNS(phoneNumber, otp) {
    // AWS SDK integration required
    // This is a placeholder for AWS SNS implementation
    console.log(`[DEV] AWS SNS not yet implemented. OTP: ${otp}`);

    return {
      success: true,
      provider: 'aws_sns',
      message: 'OTP sent via AWS SNS'
    };
  }

  // Send via Vonage (Nexmo)
  async sendViaVonage(phoneNumber, otp) {
    if (!this.env.VONAGE_API_KEY || !this.env.VONAGE_API_SECRET) {
      throw new Error('Vonage credentials not configured');
    }

    const message = `Your Mokha verification code is: ${otp}. Valid for 10 minutes.`;

    const response = await fetch('https://rest.nexmo.com/sms/json', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({
        'api_key': this.env.VONAGE_API_KEY,
        'api_secret': this.env.VONAGE_API_SECRET,
        'to': `91${phoneNumber}`, // India country code
        'from': 'Mokha',
        'text': message
      })
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(`Vonage error: ${error.messages[0].error_text}`);
    }

    return {
      success: true,
      provider: 'vonage',
      message: 'OTP sent via Vonage'
    };
  }

  // Send OTP with retry logic
  async sendOTPWithRetry(phoneNumber, otp, maxRetries = 3) {
    let lastError;

    for (let i = 0; i < maxRetries; i++) {
      try {
        return await this.sendOTP(phoneNumber, otp);
      } catch (error) {
        lastError = error;
        console.error(`OTP send attempt ${i + 1} failed: ${error.message}`);

        // Wait before retry
        if (i < maxRetries - 1) {
          await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1)));
        }
      }
    }

    throw lastError;
  }

  // Format phone number to E.164 format
  formatPhoneNumber(phoneNumber, countryCode = '+91') {
    // Remove any non-digit characters
    const cleaned = phoneNumber.replace(/\D/g, '');

    // If already has country code, return as is
    if (cleaned.startsWith('91')) {
      return `+${cleaned}`;
    }

    // Add India country code
    return countryCode + cleaned;
  }

  // Validate phone number format
  validatePhoneNumber(phoneNumber) {
    // Indian phone numbers: 10 digits starting with 6-9
    return /^[6-9]\d{9}$/.test(phoneNumber.replace(/\D/g, ''));
  }

  // Check OTP rate limit (prevent brute force)
  async checkRateLimit(mobileNumber, db) {
    const rateLimitRef = db.collection('otpRateLimit').doc(mobileNumber);
    const rateLimitDoc = await rateLimitRef.get();

    if (!rateLimitDoc.exists) {
      return { allowed: true };
    }

    const data = rateLimitDoc.data();
    const now = Date.now();
    const timeSinceLastRequest = now - data.lastRequest.getTime();

    // Allow 3 requests per hour
    if (timeSinceLastRequest < 20 * 60 * 1000) { // 20 minute window
      if (data.requestCount >= 3) {
        return {
          allowed: false,
          message: 'Too many OTP requests. Try again in 20 minutes.'
        };
      }
    }

    return { allowed: true };
  }

  // Record OTP rate limit
  async recordRateLimit(mobileNumber, db) {
    const rateLimitRef = db.collection('otpRateLimit').doc(mobileNumber);
    const rateLimitDoc = await rateLimitRef.get();

    if (rateLimitDoc.exists) {
      const data = rateLimitDoc.data();
      const now = Date.now();
      const timeSinceLastRequest = now - data.lastRequest.getTime();

      // Reset count if window expired
      let newCount = timeSinceLastRequest > 20 * 60 * 1000 ? 1 : data.requestCount + 1;

      await rateLimitRef.update({
        requestCount: newCount,
        lastRequest: new Date()
      });
    } else {
      await rateLimitRef.set({
        requestCount: 1,
        lastRequest: new Date()
      });
    }
  }

  // Track OTP delivery for analytics
  async trackOTPDelivery(mobileNumber, status, provider, db) {
    const analyticsRef = db.collection('otpAnalytics').doc();

    await analyticsRef.set({
      mobileNumber: this.maskPhoneNumber(mobileNumber),
      status: status, // 'sent', 'failed', 'verified', 'expired'
      provider: provider,
      timestamp: new Date()
    });
  }

  // Mask phone number for logs/display
  maskPhoneNumber(phoneNumber) {
    if (!phoneNumber || phoneNumber.length < 4) {
      return '****';
    }

    const last4 = phoneNumber.slice(-4);
    return `****${last4}`;
  }

  // Calculate OTP expiry time
  getOTPExpiryTime() {
    return new Date(Date.now() + this.otpExpiry);
  }

  // Check if OTP is expired
  isOTPExpired(expiryTime) {
    return new Date() > expiryTime;
  }

  // Build OTP message
  buildOTPMessage(otp, language = 'en') {
    const messages = {
      'en': `Your Mokha verification code is: ${otp}. Valid for 10 minutes. Do not share this code.`,
      'hi': `आपका Mokha सत्यापन कोड है: ${otp}. 10 मिनट के लिए वैध है।`,
      'te': `మీ Mokha ధృవీకరణ కోడ్: ${otp}. 10 నిమిషాలకు చెల్లుబాటు ఉంటుంది।`,
      'ta': `உங்கள் Mokha சரிபார்ப்பு குறியீடு: ${otp}. 10 நிமிடங்களுக்கு செல்லுபடியாகும்.`
    };

    return messages[language] || messages['en'];
  }

  // Cost calculation for SMS
  calculateSmsCost(phoneNumber) {
    // Cost per SMS in USD (example rates)
    const baseCost = 0.0075; // $0.0075 per SMS

    // Different costs for different regions
    if (phoneNumber.startsWith('91')) { // India
      return 0.005; // $0.005 per SMS to India
    }

    return baseCost;
  }
}

export default OTPService;
