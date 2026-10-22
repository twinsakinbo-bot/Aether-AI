import { redirect } from 'next/navigation';

/**
 * The chat interface is gone. The product is a gateway, and the playground is
 * where a prompt gets sent by hand.
 *
 * This redirect exists so an old bookmark lands somewhere useful instead of a
 * 404.
 */
export default function ChatRedirect() {
  redirect('/playground');
}
