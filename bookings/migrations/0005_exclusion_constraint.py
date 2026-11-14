from django.db import migrations


def create_exclusion_constraint(apps, schema_editor):
    if schema_editor.connection.vendor != 'postgresql':
        return
    schema_editor.execute("CREATE EXTENSION IF NOT EXISTS btree_gist;")
    schema_editor.execute("""
        ALTER TABLE bookings_booking
        ADD CONSTRAINT booking_no_overlap
        EXCLUDE USING gist (
            room_id WITH =,
            tstzrange(start_time, end_time) WITH &&
        ) WHERE (status = 'active');
    """)


def drop_exclusion_constraint(apps, schema_editor):
    if schema_editor.connection.vendor != 'postgresql':
        return
    schema_editor.execute(
        "ALTER TABLE bookings_booking DROP CONSTRAINT IF EXISTS booking_no_overlap;"
    )


class Migration(migrations.Migration):

    dependencies = [
        ('bookings', '0004_alter_booking_title'),
    ]

    operations = [
        migrations.RunPython(
            code=create_exclusion_constraint,
            reverse_code=drop_exclusion_constraint,
        ),
    ]