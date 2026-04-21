// src/hooks/useAPI.js

import { useState, useCallback } from 'react';


const API_BASE = import.meta.env.VITE_API_BASE_URL;

export const useApi = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchData = useCallback(async (url, options = {}) => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(url, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...options.headers,
        },
      });

      if (!response.ok) {
        const errBody = await response.text();
        throw new Error(`HTTP ${response.status}: ${errBody}`);
      }

      const data = await response.json();
      setLoading(false);
      return data;
    } catch (err) {
      setError(err.message);
      setLoading(false);
      throw err;
    }
  }, []);

  return { fetchData, loading, error };
};

export const useAuth = () => {
  const { fetchData, loading, error } = useApi();

  const wakeUpBackend = async () => {
    try {
      await fetchData(`${API_BASE}/`, {
        method: 'GET',
      });
    } catch (error) {
      // Ignore errors from the wake-up call
      console.warn('Backend wake-up call failed:', error);
    }
  };

  const login = async (credentials) => {
    try {
      return await fetchData(`${API_BASE}/api/auth/login`, {
        method: 'POST',
        body: JSON.stringify(credentials),
      });
    } catch (error) {
      console.log('Login failed, attempting to wake up backend and retry...');

      // Wake up the backend
      await wakeUpBackend();

      // Retry the login
      return fetchData(`${API_BASE}/api/auth/login`, {
        method: 'POST',
        body: JSON.stringify(credentials),
      });
    }
  };

  const signup = async (userData) => {
    try {
      return await fetchData(`${API_BASE}/api/auth/signup`, {
        method: 'POST',
        body: JSON.stringify(userData),
      });
    } catch (error) {
      console.log('Signup failed, attempting to wake up backend and retry...');

      // Wake up the backend
      await wakeUpBackend();

      // Retry the signup
      return fetchData(`${API_BASE}/api/auth/signup`, {
        method: 'POST',
        body: JSON.stringify(userData),
      });
    }
  };

  const logout = async () => {
    return fetchData(`${API_BASE}/api/auth/logout`, {
      method: 'POST',
    });
  };

  return { login, signup, logout, loading, error };
};

export const useChatbot = () => {
  const { fetchData } = useApi();

  const sendMessage = async (userId, prompt) => {
    return fetchData(`${API_BASE}/api/chatbot/message`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId, prompt }),
    });
  };

  const getHistory = async (userId) => {
    return fetchData(`${API_BASE}/api/chatbot/history?user_id=${userId}`);
  };

  return { sendMessage, getHistory };
};