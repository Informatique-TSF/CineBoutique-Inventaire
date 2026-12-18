using FluentMigrator;

namespace CineBoutique.Inventory.Infrastructure.Migrations;

/// <summary>
/// Ajoute la boutique « CinéBoutique Valmy » (demande d'Arnaud, décembre 2026).
/// L'application n'a pas d'écran de création de boutique, et une boutique sans administrateur est inutilisable :
/// seul un administrateur de la boutique peut y créer des utilisateurs. La migration crée donc aussi les comptes,
/// sur le modèle des autres boutiques de province (un administrateur et trois utilisateurs).
/// Restent à faire dans l'administration de l'application : zones, catalogue, code office MCS, noms des utilisateurs.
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
SELECT uuid_generate_v4(), s."Id", u.login, u.display_name, u.is_admin, '', FALSE
FROM "Shop" AS s
CROSS JOIN (VALUES
    ('administrateur', 'Administrateur', TRUE),
    ('utilisateur-valmy-1', 'Utilisateur Valmy 1', FALSE),
    ('utilisateur-valmy-2', 'Utilisateur Valmy 2', FALSE),
    ('utilisateur-valmy-3', 'Utilisateur Valmy 3', FALSE)
) AS u(login, display_name, is_admin)
WHERE LOWER(s."Name") = LOWER('CinéBoutique Valmy')
  AND NOT EXISTS (
      SELECT 1
      FROM "ShopUser" AS su
      WHERE su."ShopId" = s."Id"
        AND (su."DisplayName" = u.display_name OR LOWER(su."Login") = LOWER(u.login))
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
