import { CloseIcon } from "@chakra-ui/icons";
import { Badge, Tooltip } from "@chakra-ui/react";
import { FaCrown } from "react-icons/fa";

const UserBadgeItem = ({ user, handleFunction, admin }) => {
  const isAdmin = admin?._id?.toString() === user?._id?.toString();

  return (
    <Tooltip
      label={isAdmin ? "Group Admin" : "Click to remove"}
      hasArrow
      placement="top"
    >
      <Badge
        px={2}
        py={1}
        borderRadius="lg"
        m={1}
        mb={2}
        fontSize={12}
        colorScheme={isAdmin ? undefined : "purple"}
        bgColor={isAdmin ? "#38A169" : undefined} // Chakra's green.500
        color={isAdmin ? "white" : undefined}
        cursor={isAdmin ? "default" : "pointer"}
        onClick={isAdmin ? undefined : handleFunction}
        display="flex"
        alignItems="center"
        gap="6px"
        _hover={{
          transform: "scale(1.05)",
          boxShadow: "md",
        }}
        transition="all 0.2s ease-in-out"
      >
        {user.name}
        {isAdmin && (
          <FaCrown
            style={{ marginLeft: "5px", color: "gold", fontSize: "15px" }}
          />
        )}
        {!isAdmin && <CloseIcon boxSize={2.5} />}
      </Badge>
    </Tooltip>
  );
};

export default UserBadgeItem;
