
import { useEffect, useRef } from "react";
import ReCAPTCHA from "react-google-recaptcha";

function Recaptcha({ onVerify, resetKey = 0 }) {
  const captchaRef = useRef(null);
  const siteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY;

  // Reset reCAPTCHA after an unsuccessful attempt
  useEffect(() => {
    captchaRef.current?.reset();
    onVerify("");
  }, [resetKey, onVerify]);

  const handleChange = (token) => {
    onVerify(token || "");
  };

  const handleExpired = () => {
    onVerify("");
  };

  const handleError = () => {
    onVerify("");
  };

  if (!siteKey) {
    return <p>reCAPTCHA is not configured.</p>;
  }

  return (
    <ReCAPTCHA
      ref={captchaRef}
      sitekey={siteKey}
      onChange={handleChange}
      onExpired={handleExpired}
      onErrored={handleError}
    />
  );
}

export default Recaptcha;
