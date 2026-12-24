/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useNavigate } from "react-router-dom";
import { LogOut, Monitor, Moon, SlidersHorizontal, Sun, User } from "lucide-react";
import { Avatar, Menu, MenuItem, MenuLabel, MenuSeparator } from "@openmodmail/ui";
import { useAuth } from "../auth/context";
import { useTheme } from "../theme/ThemeProvider";
import styles from "./Topbar.module.css";

const THEME_LABEL = { dark: "Dark", light: "Light", system: "System" } as const;

export function UserMenu() {
  const { user, role, logout } = useAuth();
  const { preference, cycle } = useTheme();
  const navigate = useNavigate();
  if (!user) return null;
  const ThemeIcon = preference === "dark" ? Moon : preference === "light" ? Sun : Monitor;
  return (
    <Menu
      label="Account"
      trigger={
        <button
          type="button"
          className={styles.userButton}
          aria-label={`Account menu for ${user.displayName}`}
        >
          <Avatar name={user.displayName} src={user.avatarUrl} size="sm" />
        </button>
      }
    >
      <MenuLabel>
        {user.displayName}
        {role ? ` · ${role.name}` : ""}
      </MenuLabel>
      <MenuItem icon={<User />} onSelect={() => navigate("/account/profile")}>
        Profile
      </MenuItem>
      <MenuItem icon={<SlidersHorizontal />} onSelect={() => navigate("/account/preferences")}>
        Preferences
      </MenuItem>
      <MenuItem icon={<ThemeIcon />} onSelect={cycle}>
        Theme: {THEME_LABEL[preference]}
      </MenuItem>
      <MenuSeparator />
      <MenuItem
        icon={<LogOut />}
        onSelect={() => void logout().then(() => navigate("/login", { replace: true }))}
      >
        Log out
      </MenuItem>
    </Menu>
  );
}
