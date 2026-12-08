
// Verifies the reCAPTCHA token with Google's verification API
async function verifyRecaptcha(token) {
  const secretKey = process.env.RECAPTCHA_SECRET_KEY;

  // Reject requests if the token or server configuration is missing
  if (!secretKey || typeof token !== 'string' || !token.trim()) {
    return false;
  }

  try {
    const params = new URLSearchParams({
      secret: secretKey,
      response: token,
    });

    const response = await fetch(
      'https://www.google.com/recaptcha/api/siteverify',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params,
        signal: AbortSignal.timeout(5000),
      }
    );

    if (!response.ok) {
      return false;
    }

    const data = await response.json();

    // Reject invalid or expired CAPTCHA tokens
    if (data.success !== true) {
      return false;
    }

    // Only accept tokens generated from approved hostnames
    const allowedHostnames = (
      process.env.RECAPTCHA_HOSTNAMES || 'localhost'
    )
      .split(',')
      .map((hostname) => hostname.trim().toLowerCase())
      .filter(Boolean);

    const hostname = String(data.hostname || '').toLowerCase();

    if (!allowedHostnames.includes(hostname)) {
      return false;
    }

    return true;

  } catch (err) {
    console.error('reCAPTCHA verification request failed');
    return false;
  }
}

module.exports = verifyRecaptcha;
