# Board Filters

The board supports a [range of filters](#available-filters) that you can apply [in multiple ways](#applying-filters). Filters are deep links that can be [shared and bookmarked freely](#storing-and-sharing-filters).


## Available Filters

The board supports the following filters:

| Filter | Description | Example |
| :--- | :--- | :--- |
| Text | Filter by title and body text; `@me` finds mentions of the logged-in user | `Foo`, `@me` |
| `is` | Filter by a card state | `is:assigned`, `is:open`, ... |
| `created`, `updated` | Filter card by temporal state | `created:>=2020-09-23`, `updated:@last_week` |
| `assignee`, `reviewer`, `author`, `commented`, `involves` | Filter for cards that involve a specific user | `involves:nikku`, `author:@me` |
| `milestone` | Filter by [milestone](https://docs.github.com/en/github/managing-your-work-on-github/about-milestones) | `milestone:M1` |
| `label` | Filter by [label](https://docs.github.com/en/github/managing-your-work-on-github/managing-labels) | `label:critical` |
| `repo` | Filter by repository | `repo:"nikku/wuffle"` |
| `column` | Filter by board column | `column:Inbox`, `column:"Needs Review"` |
| `ref` | Filter for a card and the cards [linked](./ISSUE_LINKS.md) to it | `ref:nikku/wuffle#1` |

The board applies its configured default filter when the search is empty. A custom search replaces it: use `@defaultFilter is:unassigned` to keep the default and narrow the results, or `!@defaultFilter` to show cards the default excludes.

### Using Boolean Operations

Per default, filters get chained together by the board with _and_ semantics. To change this use the operators `AND`, `OR`, and `NOT` to combine search terms.

As an example, use the `OR` keyword to combine groups with _or_ semantics:

```
repo:foo/bar label:bug OR repo:baz/qux
```

This matches issues that either belong to repository `foo/bar` with label `bug`, or to repository `baz/qux`.

In addition, you can use `()` to group searches:

```
(is:closed OR label:bug) AND repo:foo/bar
```

This matches issues that belong to the repository `foo/bar` that are either closed or have the label `bug`.

## Applying Filters

Filters can be applied via the [filter widget](#filter-widget) or by [clicking board elements with modifier keys](#filtering-via-board-elements).


### Filter Widget

The filter widget supports you in creating your filters via auto-completion. It only considers data available on the board, thus providing a convenient way to refine your existing filters with additional modifiers.


### Filtering via Board Elements

Click board elements such as issue links, avatars, milestones, and tags with a modifier key to toggle filters for the respective details.

Add a filter via `SHIFT + click`, set a filter via `ALT + click`.


## Storing and Sharing Filters

A unique deep link identifies a filtered view. Bookmark a filtered view in your browser or share it with other stakeholders. Keep in mind that the cards someone sees depend on her access to the underlying GitHub issues.
