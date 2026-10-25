import axios from 'axios';

const getDefaultBaseURL = () => {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL;
  }
  return 'http://localhost:4000/api';
};

// Create axios instance with base configuration
const api = axios.create({
  baseURL: getDefaultBaseURL(),
  withCredentials: true, // Still send cookies for backwards compatibility
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor - Add Authorization header from localStorage and adapt LAN hostname
api.interceptors.request.use(
  (config) => {
    if (typeof window !== 'undefined') {
      const browserHost = window.location.hostname;
      const configuredBase = config.baseURL || getDefaultBaseURL();

      // Only adapt the hostname when:
      //  1. The browser is on a LAN IP (not localhost), AND
      //  2. The configured API URL points to localhost/127.0.0.1
      // This keeps LAN access working without breaking tunnel/production URLs.
      if (browserHost && browserHost !== 'localhost' && browserHost !== '127.0.0.1') {
        try {
          const baseUrl = new URL(configuredBase, window.location.origin);
          const isConfiguredLocalhost = baseUrl.hostname === 'localhost' || baseUrl.hostname === '127.0.0.1';
          if (isConfiguredLocalhost) {
            config.baseURL = `${window.location.protocol}//${browserHost}:${baseUrl.port || '4000'}${baseUrl.pathname}`;
          }
          // When configured URL is already a remote host (e.g. Cloudflare tunnel),
          // do NOT rewrite — use it as-is.
        } catch {
          // If URL parsing fails, preserve config.baseURL
        }
      }

      // Get token from localStorage and add to header
      const token = localStorage.getItem('token');
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor
api.interceptors.response.use(
  (response) => {
    return response;
  },
  (error) => {
    // Handle common errors
    if (error.response) {
      const { status } = error.response;
      
      // Unauthorized - will be handled by auth context
      if (status === 401) {
        // Don't redirect here, let the auth context handle it
      }
      
      // Forbidden - no permission
      if (status === 403) {
        console.error('Access denied');
      }
      
      // Server error
      if (status >= 500) {
        console.error('Server error');
      }
    }
    
    return Promise.reject(error);
  }
);

export default api;
