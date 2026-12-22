import React from 'react';
import './CustomAlert.scss';

interface CustomAlertProps {
  isOpen: boolean;
  title?: string;
  message: string;
  onClose: () => void;
}

export const CustomAlert: React.FC<CustomAlertProps> = ({
  isOpen,
  title = "Thông báo",
  message,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div className="custom-alert-overlay">
      <div className="custom-alert-box">
        <h4 className="alert-title">{title}</h4>
        <p className="alert-message">{message}</p>
        <button type="button" className="alert-btn" onClick={onClose}>
          Xác nhận
        </button>
      </div>
    </div>
  );
};