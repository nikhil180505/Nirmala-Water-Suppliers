-- Install a compatibility trigger before the destination-snapshot migration.
-- On the old schema it is a no-op. Once the snapshot columns exist, legacy
-- API inserts that only provide addressId inherit the address as their
-- immutable destination snapshot. Explicit snapshots from the new API win.
CREATE OR REPLACE FUNCTION populate_destination_snapshot_from_address()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  row_data JSONB;
  address_data RECORD;
BEGIN
  row_data := to_jsonb(NEW);

  -- This migration runs before the snapshot columns are added. Old API writes
  -- during that phase must continue unchanged.
  IF NOT (row_data ? 'deliveryAddressSnapshot') THEN
    RETURN NEW;
  END IF;

  IF row_data ->> 'deliveryAddressSnapshot' IS NOT NULL
     AND row_data ->> 'deliveryLatitudeSnapshot' IS NOT NULL
     AND row_data ->> 'deliveryLongitudeSnapshot' IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT "formattedAddress", "landmark", "latitude", "longitude",
         "locationAccuracyMeters", "locationCapturedAt"
    INTO address_data
    FROM "addresses"
   WHERE "id" = row_data ->> 'addressId';

  IF NOT FOUND THEN
    -- The existing address foreign key will report an invalid addressId.
    RETURN NEW;
  END IF;

  row_data := row_data || jsonb_build_object(
    'deliveryAddressSnapshot', COALESCE(row_data ->> 'deliveryAddressSnapshot', address_data."formattedAddress"),
    'deliveryLandmarkSnapshot', COALESCE(row_data ->> 'deliveryLandmarkSnapshot', address_data."landmark"),
    'deliveryLatitudeSnapshot', COALESCE((row_data ->> 'deliveryLatitudeSnapshot')::NUMERIC, address_data."latitude"),
    'deliveryLongitudeSnapshot', COALESCE((row_data ->> 'deliveryLongitudeSnapshot')::NUMERIC, address_data."longitude"),
    'deliveryLocationAccuracyMetersSnapshot', COALESCE((row_data ->> 'deliveryLocationAccuracyMetersSnapshot')::NUMERIC, address_data."locationAccuracyMeters"),
    'deliveryLocationCapturedAtSnapshot', COALESCE((row_data ->> 'deliveryLocationCapturedAtSnapshot')::TIMESTAMP, address_data."locationCapturedAt")
  );

  NEW := jsonb_populate_record(NEW, row_data);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_destination_snapshot_compat ON "orders";
CREATE TRIGGER orders_destination_snapshot_compat
BEFORE INSERT ON "orders"
FOR EACH ROW EXECUTE FUNCTION populate_destination_snapshot_from_address();

DROP TRIGGER IF EXISTS tanker_requests_destination_snapshot_compat ON "tanker_requests";
CREATE TRIGGER tanker_requests_destination_snapshot_compat
BEFORE INSERT ON "tanker_requests"
FOR EACH ROW EXECUTE FUNCTION populate_destination_snapshot_from_address();
