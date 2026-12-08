UPDATE `food_entries` SET
	`calories` = ROUND(`calories` / `quantity`, 2),
	`protein` = ROUND(`protein` / `quantity`, 2),
	`carbohydrate` = ROUND(`carbohydrate` / `quantity`, 2),
	`fat` = ROUND(`fat` / `quantity`, 2),
	`fiber` = ROUND(`fiber` / `quantity`, 2),
	`sugar` = ROUND(`sugar` / `quantity`, 2),
	`sodium` = ROUND(`sodium` / `quantity`, 2);
