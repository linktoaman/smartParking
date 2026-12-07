CREATE TABLE offices (
    id uuid PRIMARY KEY,
    name text NOT NULL CHECK (btrim(name) <> ''),
    time_zone text NOT NULL
);

CREATE FUNCTION validate_office_time_zone() RETURNS trigger
LANGUAGE plpgsql AS $function$
BEGIN
    IF NEW.time_zone IN ('localtime', 'posixrules')
        OR NEW.time_zone LIKE 'posix/%'
        OR NEW.time_zone LIKE 'right/%'
        OR NOT EXISTS (
            SELECT 1
            FROM pg_catalog.pg_timezone_names AS zone
            WHERE zone.name = NEW.time_zone
        )
    THEN
        RAISE check_violation USING
            MESSAGE = 'Office time_zone must be a recognized IANA name',
            CONSTRAINT = 'offices_time_zone_iana';
    END IF;
    RETURN NEW;
END;
$function$;

CREATE TRIGGER offices_time_zone_iana
BEFORE INSERT OR UPDATE OF time_zone ON offices
FOR EACH ROW EXECUTE FUNCTION validate_office_time_zone();
