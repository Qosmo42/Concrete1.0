// // // // // import React from "react";
// // // // // import ScrollableFeed from "react-scrollable-feed";
// // // // // import { Avatar } from "@chakra-ui/avatar";
// // // // // import { Tooltip } from "@chakra-ui/tooltip";
// // // // // import {
// // // // //   isLastMessage,
// // // // //   isSameSender,
// // // // //   isSameSenderMargin,
// // // // //   isSameUser,
// // // // // } from "../config/ChatLogics";
// // // // // import { ChatState } from "../Context/chatProvider";
// // // // // const ScrollableChat = ({ messages }) => {
// // // // //   const { user } = ChatState();
// // // // //   return (
// // // // //     <ScrollableFeed>
// // // // //       {messages &&
// // // // //         messages.map((m, i) => (
// // // // //           <div style={{ display: "flex" }} key={m._id}>
// // // // //             {(isSameSender(messages, m, i, user._id) ||
// // // // //               isLastMessage(messages, i, user._id)) && (
// // // // //               <Tooltip label={m.sender.name} placement="bottom-start" hasArrow>
// // // // //                 <Avatar
// // // // //                   mt="7px"
// // // // //                   mr={1}
// // // // //                   size="sm"
// // // // //                   cursor="pointer"
// // // // //                   name={m.sender.name}
// // // // //                   src={m.sender.pic}
// // // // //                 />
// // // // //               </Tooltip>
// // // // //             )}
// // // // //             <span
// // // // //               style={{
// // // // //                 backgroundColor: `${
// // // // //                   m.sender._id === user._id ? "#BEE3F8" : "#B9F5D0"
// // // // //                 }`,
// // // // //                 marginLeft: isSameSenderMargin(messages, m, i, user._id),
// // // // //                 marginTop: isSameUser(messages, m, i, user._id) ? 3 : 10,
// // // // //                 borderRadius: "20px",
// // // // //                 padding: "5px 15px",
// // // // //                 maxWidth: "75%",
// // // // //               }}
// // // // //             >
// // // // //               {m.content}
// // // // //             </span>
// // // // //           </div>
// // // // //         ))}
// // // // //     </ScrollableFeed>
// // // // //   );
// // // // // };

// // // // // export default ScrollableChat;
// // // // import React from "react";
// // // // import ScrollableFeed from "react-scrollable-feed";
// // // // import { Avatar } from "@chakra-ui/avatar";
// // // // import { Tooltip } from "@chakra-ui/tooltip";
// // // // import {
// // // //   isLastMessage,
// // // //   isSameSender,
// // // //   isSameSenderMargin,
// // // //   isSameUser,
// // // // } from "../config/ChatLogics";
// // // // import { ChatState } from "../Context/chatProvider";

// // // // const ScrollableChat = ({ messages }) => {
// // // //   const { user } = ChatState();

// // // //   const renderMedia = (mediaUrl) => {
// // // //     if (!mediaUrl) return null;

// // // //     const isImage = /\.(jpg|jpeg|png|gif)$/i.test(mediaUrl);
// // // //     const isVideo = /\.(mp4|webm|ogg)$/i.test(mediaUrl);

// // // //     if (isImage) {
// // // //       return (
// // // //         <img
// // // //           src={mediaUrl}
// // // //           alt="media"
// // // //           style={{
// // // //             maxWidth: "200px",
// // // //             maxHeight: "200px",
// // // //             borderRadius: "8px",
// // // //             marginTop: "5px",
// // // //           }}
// // // //         />
// // // //       );
// // // //     } else if (isVideo) {
// // // //       return (
// // // //         <video
// // // //           src={mediaUrl}
// // // //           controls
// // // //           style={{
// // // //             maxWidth: "250px",
// // // //             borderRadius: "8px",
// // // //             marginTop: "5px",
// // // //           }}
// // // //         />
// // // //       );
// // // //     } else {
// // // //       return (
// // // //         <a
// // // //           href={mediaUrl}
// // // //           target="_blank"
// // // //           rel="noopener noreferrer"
// // // //           style={{ color: "blue", marginTop: "5px", display: "block" }}
// // // //         >
// // // //           📎 Download File
// // // //         </a>
// // // //       );
// // // //     }
// // // //   };

// // // //   return (
// // // //     <ScrollableFeed>
// // // //       {messages &&
// // // //         messages.map((m, i) => (
// // // //           <div style={{ display: "flex" }} key={m._id}>
// // // //             {(isSameSender(messages, m, i, user._id) ||
// // // //               isLastMessage(messages, i, user._id)) && (
// // // //               <Tooltip label={m.sender.name} placement="bottom-start" hasArrow>
// // // //                 <Avatar
// // // //                   mt="7px"
// // // //                   mr={1}
// // // //                   size="sm"
// // // //                   cursor="pointer"
// // // //                   name={m.sender.name}
// // // //                   src={m.sender.pic}
// // // //                 />
// // // //               </Tooltip>
// // // //             )}
// // // //             <span
// // // //               style={{
// // // //                 backgroundColor:
// // // //                   m.sender._id === user._id ? "#BEE3F8" : "#B9F5D0",
// // // //                 marginLeft: isSameSenderMargin(messages, m, i, user._id),
// // // //                 marginTop: isSameUser(messages, m, i, user._id) ? 3 : 10,
// // // //                 borderRadius: "20px",
// // // //                 padding: "5px 15px",
// // // //                 maxWidth: "75%",
// // // //                 display: "flex",
// // // //                 flexDirection: "column",
// // // //               }}
// // // //             >
// // // //               {m.content}
// // // //               {renderMedia(m.media)}
// // // //             </span>
// // // //           </div>
// // // //         ))}
// // // //     </ScrollableFeed>
// // // //   );
// // // // };

// // // // export default ScrollableChat;

// // // import React, { useState } from "react";
// // // import ScrollableFeed from "react-scrollable-feed";
// // // import { Avatar } from "@chakra-ui/avatar";
// // // import { Tooltip } from "@chakra-ui/tooltip";
// // // import {
// // //   isLastMessage,
// // //   isSameSender,
// // //   isSameSenderMargin,
// // //   isSameUser,
// // // } from "../config/ChatLogics";
// // // import { ChatState } from "../Context/chatProvider";
// // // import {
// // //   Image,
// // //   Text,
// // //   Modal,
// // //   ModalOverlay,
// // //   ModalContent,
// // //   ModalBody,
// // //   useDisclosure,
// // // } from "@chakra-ui/react";

// // // const ScrollableChat = ({ messages }) => {
// // //   const { user } = ChatState();
// // //   const { isOpen, onOpen, onClose } = useDisclosure();
// // //   const [selectedMedia, setSelectedMedia] = useState(null);

// // //   const handleMediaClick = (url) => {
// // //     setSelectedMedia(url);
// // //     onOpen();
// // //   };

// // //   return (
// // //     <>
// // //       <ScrollableFeed>
// // //         {messages &&
// // //           messages.map((m, i) => (
// // //             <div style={{ display: "flex" }} key={m._id}>
// // //               {(isSameSender(messages, m, i, user._id) ||
// // //                 isLastMessage(messages, i, user._id)) && (
// // //                 <Tooltip
// // //                   label={m.sender.name}
// // //                   placement="bottom-start"
// // //                   hasArrow
// // //                 >
// // //                   <Avatar
// // //                     mt="7px"
// // //                     mr={1}
// // //                     size="sm"
// // //                     cursor="pointer"
// // //                     name={m.sender.name}
// // //                     src={m.sender.pic}
// // //                   />
// // //                 </Tooltip>
// // //               )}

// // //               <span
// // //                 style={{
// // //                   backgroundColor: `${
// // //                     m.sender._id === user._id ? "#BEE3F8" : "#B9F5D0"
// // //                   }`,
// // //                   marginLeft: isSameSenderMargin(messages, m, i, user._id),
// // //                   marginTop: isSameUser(messages, m, i, user._id) ? 3 : 10,
// // //                   borderRadius: "20px",
// // //                   padding: m.media ? "3px" : "5px 15px", // 🔻 Less padding for media
// // //                   maxWidth: "75%",
// // //                   overflowWrap: "break-word",
// // //                 }}
// // //               >
// // //                 {m.media ? (
// // //                   <Image
// // //                     src={m.media}
// // //                     maxW="250px"
// // //                     maxH="250px"
// // //                     borderRadius="10px"
// // //                     cursor="pointer"
// // //                     onClick={() => handleMediaClick(m.media)}
// // //                     alt="uploaded"
// // //                   />
// // //                 ) : (
// // //                   <Text>{m.content}</Text>
// // //                 )}
// // //               </span>
// // //             </div>
// // //           ))}
// // //       </ScrollableFeed>

// // //       {/* 🔍 Full-screen media modal */}
// // //       <Modal isOpen={isOpen} onClose={onClose} size="4xl" isCentered>
// // //         <ModalOverlay />
// // //         <ModalContent bg="transparent" boxShadow="none">
// // //           <ModalBody p={0}>
// // //             <Image src={selectedMedia} w="100%" h="auto" borderRadius="md" />
// // //           </ModalBody>
// // //         </ModalContent>
// // //       </Modal>
// // //     </>
// // //   );
// // // };

// // // export default ScrollableChat;
// // import React, { useState } from "react";
// // import ScrollableFeed from "react-scrollable-feed";
// // import { Avatar } from "@chakra-ui/avatar";
// // import { Tooltip } from "@chakra-ui/tooltip";
// // import {
// //   isLastMessage,
// //   isSameSender,
// //   isSameSenderMargin,
// //   isSameUser,
// // } from "../config/ChatLogics";
// // import { ChatState } from "../Context/chatProvider";
// // import {
// //   Image,
// //   Text,
// //   Modal,
// //   ModalOverlay,
// //   ModalContent,
// //   ModalBody,
// //   useDisclosure,
// // } from "@chakra-ui/react";

// // import Zoom from "react-medium-image-zoom";
// // import "react-medium-image-zoom/dist/styles.css";

// // const ScrollableChat = ({ messages }) => {
// //   const { user } = ChatState();
// //   const { isOpen, onOpen, onClose } = useDisclosure();
// //   const [selectedMedia, setSelectedMedia] = useState(null);

// //   const handleMediaClick = (url) => {
// //     setSelectedMedia(url);
// //     onOpen();
// //   };

// //   return (
// //     <>
// //       <ScrollableFeed>
// //         {messages &&
// //           messages.map((m, i) => (
// //             <div style={{ display: "flex" }} key={m._id}>
// //               {(isSameSender(messages, m, i, user._id) ||
// //                 isLastMessage(messages, i, user._id)) && (
// //                 <Tooltip
// //                   label={m.sender.name}
// //                   placement="bottom-start"
// //                   hasArrow
// //                 >
// //                   <Avatar
// //                     mt="7px"
// //                     mr={1}
// //                     size="sm"
// //                     cursor="pointer"
// //                     name={m.sender.name}
// //                     src={m.sender.pic}
// //                   />
// //                 </Tooltip>
// //               )}

// //               <span
// //                 style={{
// //                   backgroundColor: `${
// //                     m.sender._id === user._id ? "#BEE3F8" : "#B9F5D0"
// //                   }`,
// //                   marginLeft: isSameSenderMargin(messages, m, i, user._id),
// //                   marginTop: isSameUser(messages, m, i, user._id) ? 3 : 10,
// //                   borderRadius: "20px",
// //                   padding: m.media ? "3px" : "5px 15px",
// //                   maxWidth: "75%",
// //                   overflowWrap: "break-word",
// //                 }}
// //               >
// //                 {m.media ? (
// //                   <Image
// //                     src={m.media}
// //                     maxW="250px"
// //                     maxH="250px"
// //                     borderRadius="10px"
// //                     cursor="pointer"
// //                     onClick={() => handleMediaClick(m.media)}
// //                     alt="uploaded"
// //                   />
// //                 ) : (
// //                   <Text>{m.content}</Text>
// //                 )}
// //               </span>
// //             </div>
// //           ))}
// //       </ScrollableFeed>

// //       {/* 🔍 Full-screen media modal with zoom */}
// //       <Modal isOpen={isOpen} onClose={onClose} size="4xl" isCentered>
// //         <ModalOverlay />
// //         <ModalContent bg="transparent" boxShadow="none">
// //           <ModalBody p={0}>
// //             {selectedMedia && (
// //               <Zoom>
// //                 <Image
// //                   src={selectedMedia}
// //                   w="100%"
// //                   h="auto"
// //                   borderRadius="md"
// //                   cursor="zoom-in"
// //                   alt="zoomed"
// //                 />
// //               </Zoom>
// //             )}
// //           </ModalBody>
// //         </ModalContent>
// //       </Modal>
// //     </>
// //   );
// // };

// // export default ScrollableChat;
// import React from "react";
// import ScrollableFeed from "react-scrollable-feed";
// import { Avatar } from "@chakra-ui/avatar";
// import { Tooltip } from "@chakra-ui/tooltip";
// import {
//   isLastMessage,
//   isSameSender,
//   isSameSenderMargin,
//   isSameUser,
// } from "../config/ChatLogics";
// import { ChatState } from "../Context/chatProvider";
// import { Image, Text } from "@chakra-ui/react";

// const ScrollableChat = ({ messages }) => {
//   const { user } = ChatState();

//   const handleMediaClick = (url) => {
//     window.open(url, "_blank"); // ✅ Open in new tab with native zoom
//   };

//   return (
//     <ScrollableFeed>
//       {messages &&
//         messages.map((m, i) => (
//           <div style={{ display: "flex" }} key={m._id}>
//             {(isSameSender(messages, m, i, user._id) ||
//               isLastMessage(messages, i, user._id)) && (
//               <Tooltip label={m.sender.name} placement="bottom-start" hasArrow>
//                 <Avatar
//                   mt="7px"
//                   mr={1}
//                   size="sm"
//                   cursor="pointer"
//                   name={m.sender.name}
//                   src={m.sender.pic}
//                 />
//               </Tooltip>
//             )}

//             <span
//               style={{
//                 backgroundColor: `${
//                   m.sender._id === user._id ? "#BEE3F8" : "#B9F5D0"
//                 }`,
//                 marginLeft: isSameSenderMargin(messages, m, i, user._id),
//                 marginTop: isSameUser(messages, m, i, user._id) ? 3 : 10,
//                 borderRadius: "20px",
//                 padding: m.media ? "3px" : "5px 15px",
//                 maxWidth: "75%",
//                 overflowWrap: "break-word",
//               }}
//             >
//               {m.media ? (
//                 <Image
//                   src={m.media}
//                   maxW="250px"
//                   maxH="250px"
//                   borderRadius="10px"
//                   cursor="pointer"
//                   onClick={() => handleMediaClick(m.media)}
//                   alt="uploaded"
//                 />
//               ) : (
//                 <Text>{m.content}</Text>
//               )}
//             </span>
//           </div>
//         ))}
//     </ScrollableFeed>
//   );
// };

// export default ScrollableChat;
import React, { useState } from "react";
import ScrollableFeed from "react-scrollable-feed";
import { Avatar } from "@chakra-ui/avatar";
import { Tooltip } from "@chakra-ui/tooltip";
import {
  isLastMessage,
  isSameSender,
  isSameSenderMargin,
  isSameUser,
} from "../config/ChatLogics";
import { ChatState } from "../Context/chatProvider";
import {
  Image,
  Text,
  Modal,
  ModalOverlay,
  ModalContent,
  ModalBody,
  ModalCloseButton,
  useDisclosure,
} from "@chakra-ui/react";

const ScrollableChat = ({ messages }) => {
  const { user } = ChatState();
  const { isOpen, onOpen, onClose } = useDisclosure();
  const [selectedMedia, setSelectedMedia] = useState(null);

  const handleMediaClick = (url) => {
    setSelectedMedia(url);
    onOpen();
  };

  return (
    <>
      <ScrollableFeed>
        {messages &&
          messages.map((m, i) => (
            <div style={{ display: "flex" }} key={m._id}>
              {(isSameSender(messages, m, i, user._id) ||
                isLastMessage(messages, i, user._id)) && (
                <Tooltip
                  label={m.sender.name}
                  placement="bottom-start"
                  hasArrow
                >
                  <Avatar
                    mt="7px"
                    mr={1}
                    size="sm"
                    cursor="pointer"
                    name={m.sender.name}
                    src={m.sender.pic}
                  />
                </Tooltip>
              )}

              <span
                style={{
                  backgroundColor: `${
                    m.sender._id === user._id ? "#BEE3F8" : "#B9F5D0"
                  }`,
                  marginLeft: isSameSenderMargin(messages, m, i, user._id),
                  marginTop: isSameUser(messages, m, i, user._id) ? 3 : 10,
                  borderRadius: "20px",
                  padding: m.media ? "3px" : "5px 15px",
                  maxWidth: "75%",
                  overflowWrap: "break-word",
                }}
              >
                {m.media ? (
                  <Image
                    src={m.media}
                    maxW="250px"
                    maxH="250px"
                    borderRadius="10px"
                    cursor="pointer"
                    onClick={() => handleMediaClick(m.media)}
                    alt="uploaded"
                  />
                ) : (
                  <Text>{m.content}</Text>
                )}
              </span>
            </div>
          ))}
      </ScrollableFeed>

      {/* Fullscreen Modal with Image */}
      <Modal isOpen={isOpen} onClose={onClose} size="full" isCentered>
        <ModalOverlay />
        <ModalContent bg="black">
          <ModalCloseButton color="white" fontSize="xl" />
          <ModalBody
            p={0}
            display="flex"
            justifyContent="center"
            alignItems="center"
          >
            {selectedMedia && (
              <Image
                src={selectedMedia}
                maxW="100%"
                maxH="100vh"
                objectFit="contain"
              />
            )}
          </ModalBody>
        </ModalContent>
      </Modal>
    </>
  );
};

export default ScrollableChat;
