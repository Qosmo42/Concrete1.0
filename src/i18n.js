export const DEFAULT_TEXT = {
  en: {
    welcome: "Welcome to **{server}**, {user}.\nYou're member **#{count}**. Read the rules, grab your roles, say hi.",
    goodbye: '**{username}** has left **{server}**.',
    dm: 'You just joined **{server}**. Rules and roles are in the server.',
    joined: 'joined the server',
    left: 'left the server',
    fMember: 'Member', fCreated: 'Account created', fJoined: 'Joined',
    rules: 'Rules', roles: 'Roles',
    footer: 'Unique Welcome',
  },
  fa: {
    welcome: 'سلام {user}، به **{server}** خوش اومدی.\nتو عضو شماره‌ی **{count}** هستی. خودتو خونه‌ی خودت بدون.',
    goodbye: '**{username}** از **{server}** رفت. به امید دیدار.',
    dm: 'به **{server}** خوش اومدی! خوشحالیم که کنارمونی.',
    joined: 'به جمع ما پیوست',
    left: 'سرور رو ترک کرد',
    fMember: 'عضو', fCreated: 'ساخت اکانت', fJoined: 'ورود',
    rules: 'قوانین', roles: 'رول‌ها',
    footer: 'Unique Welcome',
  },
};

export function format(text, member) {
  return text
    .replaceAll('{user}', `<@${member.id}>`)
    .replaceAll('{username}', member.user.username)
    .replaceAll('{server}', member.guild.name)
    .replaceAll('{count}', String(member.guild.memberCount));
}
