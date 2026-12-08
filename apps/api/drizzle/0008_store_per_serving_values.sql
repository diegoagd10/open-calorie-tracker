UPDATE `food_entries` SET
  `calories` = `calories` / `quantity`,
  `protein` = `protein` / `quantity`,
  `carbohydrate` = `carbohydrate` / `quantity`,
  `fat` = `fat` / `quantity`,
  `fiber` = `fiber` / `quantity`,
  `sugar` = `sugar` / `quantity`,
  `sodium` = `sodium` / `quantity`;
