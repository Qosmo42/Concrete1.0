// // const asyncHandler = require("express-async-handler");
// // const Message = require("../models/messageModel");
// // const User = require("../models/userModel");
// // const Chat = require("../models/chatModel");

// // //@description     Get all Messages
// // //@route           GET /api/Message/:chatId
// // //@access          Protected
// // const allMessages = asyncHandler(async (req, res) => {
// //   try {
// //     const messages = await Message.find({ chat: req.params.chatId })
// //       .populate("sender", "name pic email")
// //       .populate("chat");
// //     res.json(messages);
// //   } catch (error) {
// //     res.status(400);
// //     throw new Error(error.message);
// //   }
// // });

// // const sendMessage = asyncHandler(async (req, res) => {
// //   const { content, chatId } = req.body;

// //   if (!content || !chatId) {
// //     console.log("Invalid data passed into request");
// //     return res.sendStatus(400);
// //   }

// //   var newMessage = {
// //     sender: req.user._id,
// //     content: content,
// //     chat: chatId,
// //   };

// //   try {
// //     var message = await Message.create(newMessage);

// //     message = await message.populate("sender", "name pic");
// //     message = await message.populate("chat");
// //     message = await User.populate(message, {
// //       path: "chat.users",
// //       select: "name pic email",
// //     });

// //     await Chat.findByIdAndUpdate(req.body.chatId, { latestMessage: message });

// //     res.json(message);
// //   } catch (error) {
// //     res.status(400);
// //     throw new Error(error.message);
// //   }
// // });

// // module.exports = { allMessages, sendMessage };
// const asyncHandler = require("express-async-handler");
// const Message = require("../Models/messageModel");
// const User = require("../Models/userModel");
// const Chat = require("../Models/chatModel");

// // @desc    Get all messages for a chat
// // @route   GET /api/message/:chatId
// // @access  Protected
// const allMessages = asyncHandler(async (req, res) => {
//   try {
//     const messages = await Message.find({ chat: req.params.chatId })
//       .populate("sender", "name pic email")
//       .populate("chat");

//     res.json(messages);
//   } catch (error) {
//     res.status(400);
//     throw new Error(error.message);
//   }
// });

// // @desc    Send a text message
// // @route   POST /api/message
// // @access  Protected
// const sendMessage = asyncHandler(async (req, res) => {
//   const { content, chatId } = req.body;

//   if (!content || !chatId) {
//     console.log("Invalid data passed into request");
//     return res.sendStatus(400);
//   }

//   let newMessage = {
//     sender: req.user._id,
//     content,
//     chat: chatId,
//   };

//   try {
//     let message = await Message.create(newMessage);

//     message = await message.populate("sender", "name pic");
//     message = await message.populate("chat");
//     message = await User.populate(message, {
//       path: "chat.users",
//       select: "name pic email",
//     });

//     await Chat.findByIdAndUpdate(chatId, { latestMessage: message });

//     res.json(message);
//   } catch (error) {
//     res.status(400);
//     throw new Error(error.message);
//   }
// });

// // ✅ @desc Upload file message (image, video, etc.)
// // ✅ @route POST /api/message/upload
// // ✅ @access Protected
// const uploadMessageFile = asyncHandler(async (req, res) => {
//   const { chatId } = req.body;

//   if (!req.file || !chatId) {
//     return res.status(400).json({ message: "Missing file or chatId" });
//   }

//   const fileUrl = `/uploads/${req.file.filename}`;

//   let newMessage = {
//     sender: req.user._id,
//     content: "", // You can make this optional
//     chat: chatId,
//     media: fileUrl, // ✅ key part
//   };

//   try {
//     let message = await Message.create(newMessage);

//     message = await message.populate("sender", "name pic");
//     message = await message.populate("chat");
//     message = await User.populate(message, {
//       path: "chat.users",
//       select: "name pic email",
//     });

//     await Chat.findByIdAndUpdate(chatId, { latestMessage: message });

//     res.json(message);
//   } catch (error) {
//     res.status(500);
//     throw new Error("File upload failed: " + error.message);
//   }
// });

// module.exports = {
//   allMessages,
//   sendMessage,
//   uploadMessageFile, // ✅ add this
// };

const asyncHandler = require("express-async-handler");
const Message = require("../Models/messageModel");
const User = require("../Models/userModel");
const Chat = require("../Models/chatModel");

// @desc    Get all Messages
// @route   GET /api/message/:chatId
// @access  Protected
const allMessages = asyncHandler(async (req, res) => {
  try {
    const messages = await Message.find({ chat: req.params.chatId })
      .populate("sender", "name pic email")
      .populate("chat");
    res.json(messages);
  } catch (error) {
    res.status(400);
    throw new Error(error.message);
  }
});

// @desc    Send a text message
// @route   POST /api/message
// @access  Protected
const sendMessage = asyncHandler(async (req, res) => {
  const { content, chatId } = req.body;

  if (!content || !chatId) {
    console.log("Invalid data passed into request");
    return res.sendStatus(400);
  }

  const newMessage = {
    sender: req.user._id,
    content,
    chat: chatId,
  };

  try {
    let message = await Message.create(newMessage);

    message = await message.populate("sender", "name pic");
    message = await message.populate("chat");
    message = await User.populate(message, {
      path: "chat.users",
      select: "name pic email",
    });

    await Chat.findByIdAndUpdate(chatId, { latestMessage: message });

    res.json(message);
  } catch (error) {
    res.status(400);
    throw new Error(error.message);
  }
});

// @desc    Upload media file (image/video) as a message
// @route   POST /api/message/upload
// @access  Protected
const uploadMessageFile = asyncHandler(async (req, res) => {
  const { chatId } = req.body;

  if (!req.file || !chatId) {
    res.status(400);
    throw new Error("File or Chat ID is missing");
  }

  const mediaUrl = `/uploads/${req.file.filename}`; // or use full URL if needed
  const newMessage = {
    sender: req.user._id,
    media: mediaUrl,
    chat: chatId,
  };

  try {
    let message = await Message.create(newMessage);

    message = await message.populate("sender", "name pic");
    message = await message.populate("chat");
    message = await User.populate(message, {
      path: "chat.users",
      select: "name pic email",
    });

    await Chat.findByIdAndUpdate(chatId, { latestMessage: message });

    res.status(200).json(message);
  } catch (error) {
    res.status(500);
    throw new Error("Failed to upload and send media message");
  }
});

module.exports = {
  allMessages,
  sendMessage,
  uploadMessageFile, // ✅ Include upload handler
};
