/* The shared chats that exist without anyone creating them. The ids match
   data/conversations.json, so the portal can lay live messages over the same rows.
   members: null  = every student who has joined the messenger
   members: [ids] = that class only; mirrors data/conversation_members.json */
const BBA_2501 = ['u050001', 'u050012', 'u050008', 'u050019'];

/* Desks that answer students. Each student gets a private chat with a desk, shared by its staff.
   Keyed by conversation id; mirrors data/org_members.json (level 2 and above) through desk_org. */
export const DESKS = {
  helpdesk: { staff: ['s010001', 's010002'] },
  careeradvisor: { staff: ['s040001'] },
};

export const ROOMS = {
  suofficial: { members: null },
  bmufamily: { members: null },
  mktchat: { members: null },
  g2301: { members: BBA_2501 },
  stratmgmt: { members: BBA_2501 },
  corpfin: { members: BBA_2501 },
  marketing: { members: [...BBA_2501, 'u040007'] },
};
