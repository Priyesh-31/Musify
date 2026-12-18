-- Keep legacy records intact; new records are namespaced by authenticated owner.
ALTER TABLE "TrackCache" ADD COLUMN "externalId" TEXT;
