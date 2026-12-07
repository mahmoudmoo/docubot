-- Dashboard overview (DOC-21): windowed aggregates per workspace.
-- CreateIndex
CREATE INDEX "Conversation_workspaceId_createdAt_idx" ON "Conversation"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "Message_workspaceId_role_createdAt_idx" ON "Message"("workspaceId", "role", "createdAt");
