import React, { createContext, useContext, useState, useEffect } from 'react';

const AuthContext = createContext(undefined);


export const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(sessionStorage.getItem('token'));
  const [role, setRole] = useState(sessionStorage.getItem('role'));

  useEffect(() => {
    if (token) {
  sessionStorage.setItem('token', token);
    } else {
  sessionStorage.removeItem('token');
    }
    if (role) {
  sessionStorage.setItem('role', role);
    } else {
  sessionStorage.removeItem('role');
    }
  }, [token, role]);

  const login = (newToken, newRole) => {
    setToken(newToken);
    setRole(newRole);
  };

  const logout = () => {
    setToken(null);
    setRole(null);
  };

  return (
    <AuthContext.Provider value={{ token, role, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};
