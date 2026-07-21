/*
  Warnings:

  - You are about to drop the column `centerLat` on the `Neighborhood` table. All the data in the column will be lost.
  - You are about to drop the column `centerLng` on the `Neighborhood` table. All the data in the column will be lost.
  - You are about to drop the column `radiusMeters` on the `Neighborhood` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "Neighborhood" DROP COLUMN "centerLat",
DROP COLUMN "centerLng",
DROP COLUMN "radiusMeters";
