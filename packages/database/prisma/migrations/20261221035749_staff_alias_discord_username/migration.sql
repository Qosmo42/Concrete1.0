-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "publicName" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "alias" TEXT,
ADD COLUMN     "discordUsername" TEXT;
