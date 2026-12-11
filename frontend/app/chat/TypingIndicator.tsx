// Renders "X is typing..." / "X and Y are typing..." for 2.2 (typing indicator). Empty when nobody types.
function describe(users: string[]): string {
  if (users.length === 0) return '';
  if (users.length === 1) return `${users[0]} is typing...`;
  if (users.length === 2) return `${users[0]} and ${users[1]} are typing...`;
  return `${users[0]}, ${users[1]} and ${users.length - 2} other${users.length - 2 === 1 ? '' : 's'} are typing...`;
}

export default function TypingIndicator({ users }: { users: string[] }) {
  // The element is always rendered (fixed height) so the layout does not jump.
  return <p className="typing" aria-live="polite">{describe(users)}</p>;
}
