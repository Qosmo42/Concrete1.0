// import { ArrowBackIcon } from "@chakra-ui/icons";
// import {
//   Box,
//   Text,
//   Spinner,
//   FormControl,
//   Input,
//   useToast,
//   IconButton,
// } from "@chakra-ui/react";
// import React, { useRef, useState, useEffect } from "react";
// import { ChatState } from "../Context/chatProvider";
// import { getSender, getSenderFull } from "../config/ChatLogics";
// import ProfileModel from "./miscellaenous/ProfileModel";
// import UpdateGroupChatModel from "./miscellaenous/UpdateGroupChatModel";
// import ScrollableChat from "./ScrollableChat";
// import axios from "axios";
// import Lottie from "react-lottie";
// import { IoSend } from "react-icons/io5";
// import EmojiPicker from "emoji-picker-react";
// import { BsEmojiSmile } from "react-icons/bs";
// import io from "socket.io-client";
// import animationData from "../Animations/typing.json";
// import "./style.css";

// const ENDPOINT = "http://localhost:5000";

// const SingleChat = ({ fetchAgain, setFetchAgain }) => {
//   const [messages, setMessages] = useState([]);
//   const [loading, setLoading] = useState(false);
//   const [newMessage, setNewMessage] = useState("");
//   const [socketConnected, setSocketConnected] = useState(false);
//   const [typing, setTyping] = useState(false);
//   const [istyping, setIsTyping] = useState(false);
//   const [showEmojiPicker, setShowEmojiPicker] = useState(false);

//   const emojiRef = useRef();
//   const toast = useToast();
//   const socket = useRef();
//   const selectedChatCompare = useRef();

//   const { user, selectedChat, setSelectedChat, notification, setNotification } =
//     ChatState();

//   const defaultOptions = {
//     loop: true,
//     autoplay: true,
//     animationData: animationData,
//     rendererSettings: {
//       preserveAspectRatio: "xMidYMid slice",
//     },
//   };

//   const handleEmojiClick = (emojiData) => {
//     setNewMessage((prev) => prev + emojiData.emoji);
//   };

//   useEffect(() => {
//     socket.current = io(ENDPOINT);
//     socket.current.emit("setup", user);
//     socket.current.on("connected", () => setSocketConnected(true));
//     socket.current.on("typing", () => setIsTyping(true));
//     socket.current.on("stop typing", () => setIsTyping(false));
//   }, []);

//   const fetchMessages = async () => {
//     if (!selectedChat) return;

//     try {
//       const config = {
//         headers: {
//           Authorization: `Bearer ${user.token}`,
//         },
//       };

//       setLoading(true);

//       const { data } = await axios.get(
//         `/api/message/${selectedChat._id}`,
//         config
//       );
//       setMessages(data);
//       setLoading(false);
//       socket.current.emit("join chat", selectedChat._id);
//     } catch (error) {
//       toast({
//         title: "Error Occured!",
//         description: "Failed to Load the Messages",
//         status: "error",
//         duration: 5000,
//         isClosable: true,
//         position: "bottom",
//       });
//     }
//   };

//   useEffect(() => {
//     const handleMessage = (newMessageRecieved) => {
//       if (
//         !selectedChatCompare.current ||
//         selectedChatCompare.current._id !== newMessageRecieved.chat._id
//       ) {
//         if (!notification.find((n) => n._id === newMessageRecieved._id)) {
//           setNotification([newMessageRecieved, ...notification]);
//           setFetchAgain((prev) => !prev);
//         }
//       } else {
//         setMessages((prevMessages) => [...prevMessages, newMessageRecieved]);
//       }
//     };

//     if (socket.current) {
//       socket.current.on("message recieved", handleMessage);
//     }

//     return () => {
//       if (socket.current) {
//         socket.current.off("message recieved", handleMessage);
//       }
//     };
//   }, [notification, setNotification, setFetchAgain]);

//   useEffect(() => {
//     if (!socket.current) return;

//     socket.current.on("groupUpdated", (updatedChat) => {
//       if (selectedChat && selectedChat._id === updatedChat._id) {
//         setSelectedChat(updatedChat);
//       }
//       setFetchAgain((prev) => !prev);
//     });

//     return () => socket.current.off("groupUpdated");
//   }, [selectedChat, setFetchAgain, setSelectedChat]);

//   useEffect(() => {
//     const handleClickOutside = (event) => {
//       if (emojiRef.current && !emojiRef.current.contains(event.target)) {
//         setShowEmojiPicker(false);
//       }
//     };

//     if (showEmojiPicker) {
//       document.addEventListener("mousedown", handleClickOutside);
//     }

//     return () => {
//       document.removeEventListener("mousedown", handleClickOutside);
//     };
//   }, [showEmojiPicker]);

//   useEffect(() => {
//     fetchMessages();
//     selectedChatCompare.current = selectedChat;
//     setNewMessage(""); // 🔥 Clear message on chat switch
//     setShowEmojiPicker(false); // 🔥 Hide emoji panel on chat switch
//   }, [selectedChat]);

//   const typingHandler = (e) => {
//     setNewMessage(e.target.value);

//     if (!socketConnected) return;

//     if (!typing) {
//       setTyping(true);
//       socket.current.emit("typing", selectedChat._id);
//     }
//     let lastTypingTime = new Date().getTime();
//     var timerLength = 3000;
//     setTimeout(() => {
//       var timeNow = new Date().getTime();
//       var timeDiff = timeNow - lastTypingTime;
//       if (timeDiff >= timerLength && typing) {
//         socket.current.emit("stop typing", selectedChat._id);
//         setTyping(false);
//       }
//     }, timerLength);
//   };

//   const sendMessage = async (event) => {
//     if ((event.key === "Enter" || event.type === "click") && newMessage) {
//       socket.current.emit("stop Typing", selectedChat._id);
//       try {
//         const config = {
//           headers: {
//             "Content-type": "application/json",
//             Authorization: `Bearer ${user.token}`,
//           },
//         };
//         setNewMessage("");
//         const { data } = await axios.post(
//           "/api/message",
//           {
//             content: newMessage,
//             chatId: selectedChat,
//           },
//           config
//         );
//         socket.current.emit("new message", data);
//         setMessages([...messages, data]);
//       } catch (error) {
//         toast({
//           title: "Error Occured!",
//           description: "Failed to send the Message",
//           status: "error",
//           duration: 5000,
//           isClosable: true,
//           position: "bottom",
//         });
//       }
//     }
//   };

//   return (
//     <>
//       {selectedChat ? (
//         <>
//           <Text
//             fontSize={{ base: "28px", md: "30px" }}
//             pb={3}
//             px={2}
//             width="100%"
//             fontFamily="Work sans"
//             d="flex"
//             alignItems="center"
//             justifyContent={{ base: "space-between" }}
//           >
//             <IconButton
//               d={{ base: "flex", md: "none" }}
//               icon={<ArrowBackIcon />}
//               onClick={() => setSelectedChat("")}
//             />
//             {!selectedChat.isGroupChat ? (
//               <>
//                 {getSender(user, selectedChat.users)}
//                 <ProfileModel user={getSenderFull(user, selectedChat.users)} />
//               </>
//             ) : (
//               <>
//                 {selectedChat.chatName.toUpperCase()}
//                 <UpdateGroupChatModel
//                   fetchMessages={fetchMessages}
//                   fetchAgain={fetchAgain}
//                   setFetchAgain={setFetchAgain}
//                 />
//               </>
//             )}
//           </Text>
//           <Box
//             d="flex"
//             flexDir="column"
//             justifyContent="flex-end"
//             p={3}
//             bg="#E8E8E8"
//             w="100%"
//             h="100%"
//             borderRadius="lg"
//             overflowY="hidden"
//           >
//             {loading ? (
//               <Spinner
//                 size="xl"
//                 w={20}
//                 h={20}
//                 alignSelf="center"
//                 margin="auto"
//               />
//             ) : (
//               <div className="messages">
//                 <ScrollableChat messages={messages} />
//               </div>
//             )}
//             <FormControl id="first-name" isRequired mt={3}>
//               {istyping && (
//                 <div>
//                   <Lottie
//                     options={defaultOptions}
//                     width={70}
//                     style={{ marginBottom: 15, marginLeft: 0 }}
//                   />
//                 </div>
//               )}
//               <Box position="relative" display="flex" alignItems="center">
//                 <IconButton
//                   icon={<BsEmojiSmile />}
//                   variant="ghost"
//                   color="pink.400"
//                   _hover={{ bg: "pink.100" }}
//                   fontSize="20px"
//                   onClick={() => setShowEmojiPicker(!showEmojiPicker)}
//                   mr={2}
//                 />
//                 <Input
//                   variant="filled"
//                   bg="#E0E0E0"
//                   placeholder="Enter a message.."
//                   value={newMessage}
//                   onChange={typingHandler}
//                   onKeyDown={sendMessage}
//                 />
//                 <IconButton
//                   ml={2}
//                   colorScheme="blue"
//                   icon={<IoSend />}
//                   onClick={() => sendMessage({ type: "click" })}
//                 />
//                 {showEmojiPicker && (
//                   <Box
//                     ref={emojiRef}
//                     position="absolute"
//                     bottom="50px"
//                     zIndex="10"
//                     bg="white"
//                     borderRadius="md"
//                     boxShadow="md"
//                   >
//                     <EmojiPicker onEmojiClick={handleEmojiClick} />
//                   </Box>
//                 )}
//               </Box>
//             </FormControl>
//           </Box>
//         </>
//       ) : (
//         <Box d="flex" alignItems="center" justifyContent="center" h="100%">
//           <Text fontSize="3xl" pb={3} fontFamily="Work sans">
//             Click on a user to start chatting
//           </Text>
//         </Box>
//       )}
//     </>
//   );
// };

// export default SingleChat;

import { ArrowBackIcon } from "@chakra-ui/icons";
import {
  Box,
  Text,
  Spinner,
  FormControl,
  Input,
  useToast,
  IconButton,
} from "@chakra-ui/react";
import React, { useRef, useState, useEffect } from "react";
import { ChatState } from "../Context/chatProvider";
import { getSender, getSenderFull } from "../config/ChatLogics";
import ProfileModel from "./miscellaenous/ProfileModel";
import UpdateGroupChatModel from "./miscellaenous/UpdateGroupChatModel";
import ScrollableChat from "./ScrollableChat";
import axios from "axios";
import Lottie from "react-lottie";
import { IoSend } from "react-icons/io5";
import { BsEmojiSmile, BsPaperclip } from "react-icons/bs";
import EmojiPicker from "emoji-picker-react";
import io from "socket.io-client";
import animationData from "../Animations/typing.json";
import "./style.css";

const ENDPOINT = "http://localhost:5000";

const SingleChat = ({ fetchAgain, setFetchAgain }) => {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [newMessage, setNewMessage] = useState("");
  const [socketConnected, setSocketConnected] = useState(false);
  const [typing, setTyping] = useState(false);
  const [istyping, setIsTyping] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  const emojiRef = useRef();
  const fileInputRef = useRef();
  const toast = useToast();
  const socket = useRef();
  const selectedChatCompare = useRef();

  const { user, selectedChat, setSelectedChat, notification, setNotification } =
    ChatState();

  const defaultOptions = {
    loop: true,
    autoplay: true,
    animationData: animationData,
    rendererSettings: {
      preserveAspectRatio: "xMidYMid slice",
    },
  };

  const handleEmojiClick = (emojiData) => {
    setNewMessage((prev) => prev + emojiData.emoji);
  };

  useEffect(() => {
    socket.current = io(ENDPOINT);
    socket.current.emit("setup", user);
    socket.current.on("connected", () => setSocketConnected(true));
    socket.current.on("typing", () => setIsTyping(true));
    socket.current.on("stop typing", () => setIsTyping(false));
  }, []);

  const fetchMessages = async () => {
    if (!selectedChat) return;

    try {
      const config = {
        headers: { Authorization: `Bearer ${user.token}` },
      };

      setLoading(true);
      const { data } = await axios.get(
        `/api/message/${selectedChat._id}`,
        config
      );
      setMessages(data);
      setLoading(false);
      socket.current.emit("join chat", selectedChat._id);
    } catch (error) {
      toast({
        title: "Error Occured!",
        description: "Failed to Load the Messages",
        status: "error",
        duration: 5000,
        isClosable: true,
        position: "bottom",
      });
    }
  };

  const typingHandler = (e) => {
    setNewMessage(e.target.value);

    if (!socketConnected) return;

    if (!typing) {
      setTyping(true);
      socket.current.emit("typing", selectedChat._id);
    }

    let lastTypingTime = new Date().getTime();
    const timerLength = 3000;
    setTimeout(() => {
      const timeNow = new Date().getTime();
      const timeDiff = timeNow - lastTypingTime;
      if (timeDiff >= timerLength && typing) {
        socket.current.emit("stop typing", selectedChat._id);
        setTyping(false);
      }
    }, timerLength);
  };

  const sendMessage = async (event) => {
    if ((event.key === "Enter" || event.type === "click") && newMessage) {
      socket.current.emit("stop typing", selectedChat._id);
      try {
        const config = {
          headers: {
            "Content-type": "application/json",
            Authorization: `Bearer ${user.token}`,
          },
        };
        setNewMessage("");
        const { data } = await axios.post(
          "/api/message",
          {
            content: newMessage,
            chatId: selectedChat,
          },
          config
        );
        socket.current.emit("new message", data);
        setMessages([...messages, data]);
      } catch (error) {
        toast({
          title: "Error Occured!",
          description: "Failed to send the Message",
          status: "error",
          duration: 5000,
          isClosable: true,
          position: "bottom",
        });
      }
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("chatId", selectedChat._id);

      const { data } = await axios.post("/api/message/upload", formData, {
        headers: {
          "Content-Type": "multipart/form-data",
          Authorization: `Bearer ${user.token}`,
        },
      });

      socket.current.emit("new message", data);
      setMessages([...messages, data]);
    } catch (error) {
      toast({
        title: "Upload Failed",
        description: "Unable to send file.",
        status: "error",
        duration: 5000,
        isClosable: true,
      });
    }
  };

  useEffect(() => {
    const handleMessage = (newMessageRecieved) => {
      if (
        !selectedChatCompare.current ||
        selectedChatCompare.current._id !== newMessageRecieved.chat._id
      ) {
        if (!notification.find((n) => n._id === newMessageRecieved._id)) {
          setNotification([newMessageRecieved, ...notification]);
          setFetchAgain((prev) => !prev);
        }
      } else {
        setMessages((prev) => [...prev, newMessageRecieved]);
      }
    };

    if (socket.current) {
      socket.current.on("message recieved", handleMessage);
    }

    return () => {
      if (socket.current) {
        socket.current.off("message recieved", handleMessage);
      }
    };
  }, [notification, setNotification, setFetchAgain]);

  useEffect(() => {
    socket.current.on("groupUpdated", (updatedChat) => {
      if (selectedChat && selectedChat._id === updatedChat._id) {
        setSelectedChat(updatedChat);
      }
      setFetchAgain((prev) => !prev);
    });

    return () => socket.current.off("groupUpdated");
  }, [selectedChat]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (emojiRef.current && !emojiRef.current.contains(event.target)) {
        setShowEmojiPicker(false);
      }
    };

    if (showEmojiPicker) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [showEmojiPicker]);

  useEffect(() => {
    fetchMessages();
    selectedChatCompare.current = selectedChat;
    setNewMessage("");
    setShowEmojiPicker(false);
  }, [selectedChat]);

  return (
    <>
      {selectedChat ? (
        <>
          <Text
            fontSize={{ base: "28px", md: "30px" }}
            pb={3}
            px={2}
            width="100%"
            fontFamily="Work sans"
            d="flex"
            alignItems="center"
            justifyContent={{ base: "space-between" }}
          >
            <IconButton
              d={{ base: "flex", md: "none" }}
              icon={<ArrowBackIcon />}
              onClick={() => setSelectedChat("")}
            />
            {!selectedChat.isGroupChat ? (
              <>
                {getSender(user, selectedChat.users)}
                <ProfileModel user={getSenderFull(user, selectedChat.users)} />
              </>
            ) : (
              <>
                {selectedChat.chatName.toUpperCase()}
                <UpdateGroupChatModel
                  fetchMessages={fetchMessages}
                  fetchAgain={fetchAgain}
                  setFetchAgain={setFetchAgain}
                />
              </>
            )}
          </Text>
          <Box
            d="flex"
            flexDir="column"
            justifyContent="flex-end"
            p={3}
            bg="#E8E8E8"
            w="100%"
            h="100%"
            borderRadius="lg"
            overflowY="hidden"
          >
            {loading ? (
              <Spinner
                size="xl"
                w={20}
                h={20}
                alignSelf="center"
                margin="auto"
              />
            ) : (
              <div className="messages">
                <ScrollableChat messages={messages} />
              </div>
            )}
            <FormControl id="first-name" isRequired mt={3}>
              {istyping && (
                <Lottie
                  options={defaultOptions}
                  width={70}
                  style={{ marginBottom: 15, marginLeft: 0 }}
                />
              )}
              <Box position="relative" display="flex" alignItems="center">
                <IconButton
                  icon={<BsEmojiSmile />}
                  variant="ghost"
                  color="pink.400"
                  _hover={{ bg: "pink.100" }}
                  fontSize="20px"
                  onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                  mr={2}
                />
                <IconButton
                  icon={<BsPaperclip />}
                  variant="ghost"
                  color="gray.600"
                  _hover={{ bg: "gray.100" }}
                  fontSize="20px"
                  mr={2}
                  onClick={() => fileInputRef.current.click()}
                />
                <input
                  type="file"
                  ref={fileInputRef}
                  style={{ display: "none" }}
                  onChange={handleFileUpload}
                />
                <Input
                  variant="filled"
                  bg="#E0E0E0"
                  placeholder="Enter a message.."
                  value={newMessage}
                  onChange={typingHandler}
                  onKeyDown={sendMessage}
                />
                <IconButton
                  ml={2}
                  colorScheme="blue"
                  icon={<IoSend />}
                  onClick={() => sendMessage({ type: "click" })}
                />
                {showEmojiPicker && (
                  <Box
                    ref={emojiRef}
                    position="absolute"
                    bottom="50px"
                    zIndex="10"
                    bg="white"
                    borderRadius="md"
                    boxShadow="md"
                  >
                    <EmojiPicker onEmojiClick={handleEmojiClick} />
                  </Box>
                )}
              </Box>
            </FormControl>
          </Box>
        </>
      ) : (
        <Box d="flex" alignItems="center" justifyContent="center" h="100%">
          <Text fontSize="3xl" pb={3} fontFamily="Work sans">
            Click on a user to start chatting
          </Text>
        </Box>
      )}
    </>
  );
};

export default SingleChat;
