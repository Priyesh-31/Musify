-- Preserve libraries created before account-scoped metadata was introduced.
-- Run migrations before starting the new application release.
BEGIN;
INSERT INTO "TrackCache" (id, "externalId", title, artist, album, art, preview, duration, genre, source, "createdAt", "updatedAt")
SELECT owners."userId" || ':' || t.id, t.id, t.title, t.artist, t.album, t.art, t.preview, t.duration, t.genre, t.source, t."createdAt", t."updatedAt"
FROM "TrackCache" t JOIN (
  SELECT "userId", "trackId" FROM "UserLike"
  UNION SELECT "userId", "trackId" FROM "UserRecent"
  UNION SELECT p."userId", pt."trackId" FROM "PlaylistTrack" pt JOIN "Playlist" p ON p.id = pt."playlistId"
) owners ON owners."trackId" = t.id
WHERE t."externalId" IS NULL
ON CONFLICT (id) DO NOTHING;

INSERT INTO "UserLike" ("userId", "trackId", "createdAt")
SELECT l."userId", l."userId" || ':' || l."trackId", l."createdAt"
FROM "UserLike" l JOIN "TrackCache" t ON t.id = l."trackId" WHERE t."externalId" IS NULL
ON CONFLICT ("userId", "trackId") DO NOTHING;
DELETE FROM "UserLike" l USING "TrackCache" t WHERE t.id = l."trackId" AND t."externalId" IS NULL;

UPDATE "UserRecent" r SET "trackId" = r."userId" || ':' || r."trackId"
FROM "TrackCache" t WHERE t.id = r."trackId" AND t."externalId" IS NULL;

DELETE FROM "PlaylistTrack" pt USING "Playlist" p, "TrackCache" t
WHERE p.id = pt."playlistId" AND t.id = pt."trackId" AND t."externalId" IS NULL
AND EXISTS (SELECT 1 FROM "PlaylistTrack" owned WHERE owned."playlistId" = p.id AND owned."trackId" = p."userId" || ':' || t.id);
UPDATE "PlaylistTrack" pt SET "trackId" = p."userId" || ':' || pt."trackId"
FROM "Playlist" p, "TrackCache" t WHERE p.id = pt."playlistId" AND t.id = pt."trackId" AND t."externalId" IS NULL;
COMMIT;
