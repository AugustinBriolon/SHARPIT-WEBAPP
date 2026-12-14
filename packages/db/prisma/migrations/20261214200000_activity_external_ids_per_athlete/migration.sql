-- External ids are unique per athlete, not globally (ADR-194): a second account linked to the
-- same Garmin, Strava or Apple Health source must still import its own copy.
DROP INDEX IF EXISTS "Activity_stravaId_key";
DROP INDEX IF EXISTS "Activity_garminId_key";
DROP INDEX IF EXISTS "Activity_appleHealthId_key";
CREATE UNIQUE INDEX "Activity_athleteId_stravaId_key" ON "Activity"("athleteId", "stravaId");
CREATE UNIQUE INDEX "Activity_athleteId_garminId_key" ON "Activity"("athleteId", "garminId");
CREATE UNIQUE INDEX "Activity_athleteId_appleHealthId_key" ON "Activity"("athleteId", "appleHealthId");
