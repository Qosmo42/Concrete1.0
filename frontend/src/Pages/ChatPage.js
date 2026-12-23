import { ChatState } from "../Context/chatProvider";
import { Box } from "@chakra-ui/layout";
import SideDrawer from "../components/miscellaenous/SideDrawer";
import MyChats from "../components/MyChats.js";
import ChatBox from "../components/ChatBox.js";
import { useState } from "react";

//import ThemeToggle from "../components/ThemeToggle";

const ChatPage = () => {
  const { user } = ChatState();
  const [fetchAgain, setFetchAgain] = useState(false);

  return (
    <div style={{ width: "100%" }}>
      {user && <SideDrawer />}
      <Box d="flex" justifyContent="space-between" w="100%" h="91.5vh" p="10px">
        {user && <MyChats fetchAgain={fetchAgain} />}
        {user && (
          <ChatBox fetchAgain={fetchAgain} setFetchAgain={setFetchAgain} />
        )}
      </Box>
    </div>
  );
};

export default ChatPage;
