-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "vote_totals" (
    "voice" TEXT NOT NULL,
    "tune" TEXT NOT NULL,
    "winner_source" TEXT NOT NULL,
    "winner_release" TEXT NOT NULL,
    "loser_source" TEXT NOT NULL,
    "loser_release" TEXT NOT NULL,
    "votes" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "vote_totals_pkey" PRIMARY KEY ("voice","tune","winner_source","winner_release","loser_source","loser_release")
);
