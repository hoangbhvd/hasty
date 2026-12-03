ALTER TABLE "transactions" ADD COLUMN "group_tx_id" UUID;
CREATE INDEX "transactions_group_tx_id_idx" ON "transactions"("group_tx_id");
