-- Drop the chat application's tables.
--
-- The product is an AI gateway. The conversation store, the message store, the
-- usage log and the subscription record were all part of the product this
-- replaced, and nothing reads or writes them any more. Leaving them in place
-- makes the database look like it still has a chat application in it, and the
-- usage log in particular is confusing next to the gateway's own request log.
--
-- The rows go with them. They are the chat history of an application that no
-- longer exists, and there is nothing to read them into.
--
-- `Message` goes first because it carries a foreign key to `Conversation`.
-- Both carry a foreign key to `User`, which stays.

DROP TABLE IF EXISTS "Message";
DROP TABLE IF EXISTS "Conversation";
DROP TABLE IF EXISTS "UsageLog";
DROP TABLE IF EXISTS "Subscription";
