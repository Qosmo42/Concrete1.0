# ChatEase 💬

> A full-stack real-time chat application built with the MERN stack, enabling seamless one-to-one and group communication with instant messaging, media sharing, notifications, and a modern responsive interface.

![MERN](https://img.shields.io/badge/Stack-MERN-green)
![Socket.io](https://img.shields.io/badge/RealTime-Socket.io-black)
![JWT](https://img.shields.io/badge/Auth-JWT-blue)
![MongoDB](https://img.shields.io/badge/Database-MongoDB-success)
![Cloudinary](https://img.shields.io/badge/Storage-Cloudinary-orange)

---

## 🚀 Features

### 🔐 Authentication & Security

* User Registration and Login
* JWT-Based Authentication
* Protected Routes
* Secure User Sessions

### 💬 Real-Time Messaging

* One-to-One Chat
* Group Chat
* Instant Message Delivery using Socket.io
* Real-Time Updates
* Typing Indicators

### 👥 Group Management

* Create Group Chats
* Rename Groups
* Add Members
* Remove Members
* Group Administration Controls

### 🔍 User Search

* Search Users
* Start Conversations Instantly
* Manage Existing Chats

### 📁 Media Sharing

* Image Uploads
* Video Uploads
* File Sharing
* File Download Support
* Cloudinary Integration

### 🔔 Notifications

* Real-Time Message Notifications
* Unread Message Tracking

### 🎨 User Interface

* Responsive Design
* Dark Mode Support
* Modern Chakra UI Components
* User Profile Modal
* Smooth Animations

---

## 🛠️ Tech Stack

### Frontend

* React.js
* Chakra UI
* Axios
* React Router DOM
* Context API
* Socket.io Client
* Lottie Animations

### Backend

* Node.js
* Express.js
* MongoDB
* Mongoose
* JWT Authentication
* Socket.io
* Multer Middleware

### Cloud Services

* Cloudinary

---

## 📂 Project Structure

```text
ChatEase
│
├── backend
│   ├── config
│   │   ├── db.js
│   │   └── generateToken.js
│   │
│   ├── controllers
│   │   ├── userControllers.js
│   │   ├── chatControllers.js
│   │   └── messageControllers.js
│   │
│   ├── middleware
│   │   ├── authMiddleware.js
│   │   ├── errorMiddleware.js
│   │   └── uploadMiddleware.js
│   │
│   ├── Models
│   │   ├── userModel.js
│   │   ├── chatModel.js
│   │   └── messageModel.js
│   │
│   ├── routes
│   │   ├── userRoutes.js
│   │   ├── chatRoutes.js
│   │   └── messageRoutes.js
│   │
│   └── server.js
│
├── frontend
│   ├── src
│   │   ├── components
│   │   ├── Pages
│   │   ├── Context
│   │   ├── config
│   │   └── Animations
│   │
│   ├── App.js
│   └── theme.js
│
└── README.md
```

---

## ⚙️ Installation

### Clone the Repository

```bash
git clone <repository-url>
cd ChatEase
```

### Install Backend Dependencies

```bash
cd backend
npm install
```

### Install Frontend Dependencies

```bash
cd ../frontend
npm install
```

---

## 🔑 Environment Variables

Create a `.env` file inside the backend folder.

```env
PORT=5000

MONGO_URI=your_mongodb_connection_string

JWT_SECRET=your_jwt_secret

CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
```

---

## ▶️ Running the Application

### Start Backend

```bash
cd backend
npm run server
```

### Start Frontend

```bash
cd frontend
npm start
```

### Open in Browser

```text
Frontend: http://localhost:3000

Backend:  http://localhost:5000
```

---

## 🏗️ Application Architecture

```text
React + Chakra UI
        │
        ▼
     Axios
        │
        ▼
 Node.js + Express
        │
 ┌──────┼──────┐
 ▼      ▼      ▼
JWT   Socket.io MongoDB
Auth  Real-Time Database
        │
        ▼
   Cloudinary
```

---

## 🌟 Key Highlights

* Full-Stack MERN Application
* Real-Time Communication using Socket.io
* Secure JWT Authentication
* Group Chat Management
* Cloudinary Media Storage
* Responsive User Interface
* Dark Mode Support
* Scalable Backend Architecture

---

## 📸 Screenshots

### Login Page

*Add screenshot here*

### Home Page

*Add screenshot here*

### Private Chat

*Add screenshot here*

### Group Chat

*Add screenshot here*

### Dark Mode

*Add screenshot here*

---

## 📈 Future Enhancements

* Voice Messages
* Video Calling
* Message Reactions
* Message Editing
* Online Presence Tracking
* End-to-End Encryption
* Push Notifications

---

## 🎯 Learning Outcomes

Through this project, I gained hands-on experience with:

* Building scalable MERN applications
* Real-time communication using Socket.io
* JWT Authentication & Authorization
* MongoDB Data Modeling
* REST API Development
* Cloudinary Media Management
* React State Management using Context API
* Responsive UI Development with Chakra UI

---

## 🤝 Contributing

Contributions are welcome.

1. Fork the repository
2. Create a feature branch

```bash
git checkout -b feature-name
```

3. Commit changes

```bash
git commit -m "Add feature"
```

4. Push changes

```bash
git push origin feature-name
```

5. Open a Pull Request

---

## 📄 License

This project is licensed under the MIT License.

---

⭐ If you like this project, consider giving it a star.
