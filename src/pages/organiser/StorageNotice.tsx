/** Shown on both screens when saves only last until the tab closes. */
export default function StorageNotice() {
  return (
    <p className="notice" role="note">
      This browser isn&apos;t saving anything. Keep this tab open until you&apos;ve sent every
      message.
    </p>
  );
}
