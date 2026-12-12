"""Doble factor opcional: el rol admin deja de exigir MFA por definición; lo decide la política publicada."""

from django.db import migrations


def make_admin_mfa_optional(apps, schema_editor):
    RoleDefinition = apps.get_model("accounts", "RoleDefinition")
    RoleDefinition.objects.filter(slug="admin").update(requires_mfa=False)


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0008_two_roles_and_sanctions"),
    ]

    operations = [
        migrations.RunPython(make_admin_mfa_optional, migrations.RunPython.noop),
    ]
