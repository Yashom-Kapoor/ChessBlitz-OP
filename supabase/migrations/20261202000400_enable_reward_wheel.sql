-- Existing boards retain the reward offered when they were issued.
update puzzle_rewards.settings set draws_enabled = true where singleton;
