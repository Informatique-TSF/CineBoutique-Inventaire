using FluentMigrator;

namespace CineBoutique.Inventory.Infrastructure.Migrations;

/// <summary>
/// Ajoute la boutique « CinéBoutique Valmy » (demande d'Arnaud, décembre 2026).
/// L'application n'a pas d'écran de création de boutique, et une boutique sans administrateur est inutilisable :
/// seul un administrateur de la boutique peut y créer des utilisateurs. La migration crée donc aussi les comptes :
/// les mêmes que CinéBoutique Saint-Denis (comptes actifs au moment de la migration, même rôle administrateur),
/// et un « Administrateur » si aucun administrateur actif n'a été copié (base neuve, par exemple).
/// Restent à faire dans l'administration de l'application : zones, catalogue, code office MCS.
/// </summary>
[Migration(20261218090000)]
public sealed class AddShopCineBoutiqueValmy : Migration
{
    public override void Up()
    {
        Execute.Sql("""
INSERT INTO "Shop" ("Id", "Name", "Kind")
SELECT uuid_generate_v4(), 'CinéBoutique Valmy', 'boutique'
WHERE NOT EXISTS (
    SELECT 1 FROM "Shop" WHERE LOWER("Name") = LOWER('CinéBoutique Valmy')
);

INSERT INTO "ShopUser" ("Id", "ShopId", "Login", "DisplayName", "IsAdmin", "Secret_Hash", "Disabled")
SELECT uuid_generate_v4(), valmy."Id", su."Login", su."DisplayName", su."IsAdmin", su."Secret_Hash", FALSE
FROM "Shop" AS valmy
JOIN "Shop" AS saint_denis ON LOWER(saint_denis."Name") = LOWER('CinéBoutique Saint-Denis')
JOIN "ShopUser" AS su ON su."ShopId" = saint_denis."Id" AND su."Disabled" = FALSE
WHERE LOWER(valmy."Name") = LOWER('CinéBoutique Valmy')
  AND NOT EXISTS (
      SELECT 1
      FROM "ShopUser" AS existing
      WHERE existing."ShopId" = valmy."Id"
        AND (existing."DisplayName" = su."DisplayName" OR LOWER(existing."Login") = LOWER(su."Login"))
  );

INSERT INTO "ShopUser" ("Id", "ShopId", "Login", "DisplayName", "IsAdmin", "Secret_Hash", "Disabled")
SELECT uuid_generate_v4(), valmy."Id", 'administrateur', 'Administrateur', TRUE, '', FALSE
FROM "Shop" AS valmy
WHERE LOWER(valmy."Name") = LOWER('CinéBoutique Valmy')
  AND NOT EXISTS (
      SELECT 1
      FROM "ShopUser" AS existing
      WHERE existing."ShopId" = valmy."Id"
        AND existing."IsAdmin" = TRUE
        AND existing."Disabled" = FALSE
  )
  AND NOT EXISTS (
      SELECT 1
      FROM "ShopUser" AS existing
      WHERE existing."ShopId" = valmy."Id"
        AND (existing."DisplayName" = 'Administrateur' OR LOWER(existing."Login") = 'administrateur')
  );
""");
    }

    public override void Down()
    {
        // Ne supprime la boutique que si elle est encore vide : pas de zone (donc pas de comptage) ni de catalogue.
        Execute.Sql("""
DELETE FROM "ShopUser" AS su
USING "Shop" AS s
WHERE su."ShopId" = s."Id"
  AND LOWER(s."Name") = LOWER('CinéBoutique Valmy')
  AND NOT EXISTS (SELECT 1 FROM "Location" AS l WHERE l."ShopId" = s."Id")
  AND NOT EXISTS (SELECT 1 FROM "Product" AS p WHERE p."ShopId" = s."Id");

DELETE FROM "Shop" AS s
WHERE LOWER(s."Name") = LOWER('CinéBoutique Valmy')
  AND NOT EXISTS (SELECT 1 FROM "Location" AS l WHERE l."ShopId" = s."Id")
  AND NOT EXISTS (SELECT 1 FROM "Product" AS p WHERE p."ShopId" = s."Id")
  AND NOT EXISTS (SELECT 1 FROM "ShopUser" AS su WHERE su."ShopId" = s."Id");
""");
    }
}
