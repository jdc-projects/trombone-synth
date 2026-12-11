-- CreateTable
CREATE TABLE "kept_renders" (
    "model_tag" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "stored_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "kept_renders_pkey" PRIMARY KEY ("model_tag","hash")
);
