// src/contexts/AuthContext.jsx
import { createContext, useContext, useState } from 'react';
import { useApi } from '../hooks/useApi';

// Grab the base URL from process.env
const API_BASE = import.meta.env.VITE_API_BASE_URL;

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const { fetchData, loading, error } = useApi();
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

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

  const isNetworkError = (error) => {
    // Check for network/connection errors that indicate the backend is down
    return error && (
      error.message?.includes('fetch') ||
      error.message?.toLowerCase().includes('network') ||
      error.message?.toLowerCase().includes('failed to fetch') ||
      error.message?.toLowerCase().includes('load failed') ||
      error.name === 'TypeError' ||
      error.name === 'NetworkError' ||
      // Check if it's a connection refused type error
      error.message?.toLowerCase().includes('connection')
    );
  };

  const login = async (credentials) => {
    try {
      console.log('Attempting login...');
      const data = await fetchData(`${API_BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credentials),
      });
      console.log('Login successful:', data);
      setUser(data);
      setIsAuthenticated(true);
      return data;
    } catch (err) {
      console.log('Login failed with error:', err);
      
      // Check if it's a network error that might indicate the backend is sleeping
      if (isNetworkError(err)) {
        console.log('Network error detected, attempting to wake up backend and retry...');
        
        // Wake up the backend
        await wakeUpBackend();
        
        // Add a delay to give the backend time to start
        console.log('Waiting for backend to wake up...');
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        // Retry the login
        console.log('Retrying login...');
        const data = await fetchData(`${API_BASE}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(credentials),
        });
        console.log('Login retry successful:', data);
        setUser(data);
        setIsAuthenticated(true);
        return data;
      } else {
        // If it's not a network error, just throw the original error
        throw err;
      }
    }
  };

  const signup = async (userData) => {
    try {
      console.log('Attempting signup...');
      const data = await fetchData(`${API_BASE}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(userData),
      });
      console.log('Signup successful:', data);
      setUser(data);
      setIsAuthenticated(true);
      return data;
    } catch (err) {
      console.log('Signup failed with error:', err);
      
      // Check if it's a network error that might indicate the backend is sleeping
      if (isNetworkError(err)) {
        console.log('Network error detected, attempting to wake up backend and retry...');
        
        // Wake up the backend
        await wakeUpBackend();
        
        // Add a delay to give the backend time to start
        console.log('Waiting for backend to wake up...');
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        // Retry the signup
        console.log('Retrying signup...');
        const data = await fetchData(`${API_BASE}/api/auth/signup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(userData),
        });
        console.log('Signup retry successful:', data);
        setUser(data);
        setIsAuthenticated(true);
        return data;
      } else {
        // If it's not a network error, just throw the original error
        throw err;
      }
    }
  };

  const logout = async () => {
    await fetchData(`${API_BASE}/api/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    setUser(null);
    setIsAuthenticated(false);
  };

  return (
    <AuthContext.Provider
      value={{ user, isAuthenticated, login, signup, logout, loading, error }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};