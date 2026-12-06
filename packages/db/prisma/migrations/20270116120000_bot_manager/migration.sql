ALTER TABLE "bots" ADD COLUMN "managerBotId" TEXT;

CREATE INDEX "bots_managerBotId_idx" ON "bots"("managerBotId");

ALTER TABLE "bots" ADD CONSTRAINT "bots_managerBotId_fkey" FOREIGN KEY ("managerBotId") REFERENCES "bots"("id") ON DELETE SET NULL ON UPDATE CASCADE;
