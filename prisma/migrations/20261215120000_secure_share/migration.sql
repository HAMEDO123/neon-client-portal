-- "Share the proposal secured": one switch on a project's client link.
ALTER TABLE "Project" ADD COLUMN "secureShare" BOOLEAN NOT NULL DEFAULT false;
