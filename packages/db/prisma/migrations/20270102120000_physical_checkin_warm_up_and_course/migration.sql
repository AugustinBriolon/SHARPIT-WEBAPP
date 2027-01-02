-- ADR-267: a pain felt at the warm-up, and what became of it. Additive and nullable.
ALTER TYPE "PainMoment" ADD VALUE 'WARM_UP';

CREATE TYPE "PainCourse" AS ENUM ('GONE', 'STAYED', 'ROSE');

ALTER TABLE "PhysicalCheckin" ADD COLUMN "course" "PainCourse";
