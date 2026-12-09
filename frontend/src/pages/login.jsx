
import { useState } from "react";
import "../styles/auth.css";
import Recaptcha from "../components/ui/Recaptcha";

const API_URL =
  import.meta.env.VITE_API_URL || "http://localhost:3001";

function Login() {

  const [formData, setFormData] = useState({
    email: "",
    password: "",
  });

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // reCAPTCHA verification state
  const [recaptchaToken, setRecaptchaToken] = useState("");
  const [captchaResetKey, setCaptchaResetKey] = useState(0);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (loading) return;

    // Ensure the user has completed reCAPTCHA
    if (!recaptchaToken) {
      setError("Please complete the reCAPTCHA verification.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(
        `${API_URL}/api/auth/login`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...formData,
            recaptchaToken,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.fields?.[0]?.message ||
          result.error ||
          "Unable to log in."
        );
      }

      localStorage.setItem("token", result.token);
      localStorage.setItem(
        "user",
        JSON.stringify(result.user)
      );

      window.location.assign(
        result.user.role === "admin" ? "/admin" : "/"
      );

    } catch (err) {
      setError(err.message);

      // Reset CAPTCHA after an unsuccessful login attempt
      setRecaptchaToken("");
      setCaptchaResetKey((previous) => previous + 1);

    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-card">
        <h1 className="auth-logo">WHOZIN</h1>

        <p className="auth-subtitle">
          Discover events. Connect with people.
        </p>

        <h2>Welcome Back!</h2>
        <p>Log in to continue exploring events.</p>

        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit}>
          <label htmlFor="login-email">
            Email Address
          </label>
          <input
            id="login-email"
            type="email"
            name="email"
            placeholder="Enter your email"
            value={formData.email}
            onChange={handleChange}
            required
          />

          <label htmlFor="login-password">
            Password
          </label>
          <input
            id="login-password"
            type="password"
            name="password"
            placeholder="Enter your password"
            value={formData.password}
            onChange={handleChange}
            required
          />

          {/* Google reCAPTCHA verification */}
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              margin: "16px 0",
            }}
          >
            <Recaptcha
              onVerify={setRecaptchaToken}
              resetKey={captchaResetKey}
            />
          </div>

          <button
            type="submit"
            className="auth-button"
            disabled={loading || !recaptchaToken}
          >
            {loading ? "Logging In..." : "Log In"}
          </button>
        </form>

        <p className="auth-footer">
          Don't have an account?{" "}
          <a href="/signup">Sign Up</a>
        </p>
      </div>
    </div>
  );
}

export default Login;
