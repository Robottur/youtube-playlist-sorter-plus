# Playlist Sorter+

A Firefox extension that loads every video in a YouTube playlist (including
Watch Later with 1,000+ videos) so you can sort, search, filter, and clean up
the entire list.

YouTube's playlist page only loads around 100 videos at a time. Playlist
Sorter+ keeps YouTube's default list intact until you click **Sort this
playlist**, and lets you switch back anytime with **Show YouTube's list**.

## Features

- **Full-playlist loading:** Works on Watch Later and any YouTube playlist,
  even lists with thousands of videos.
- **8 sort options:** Sort ascending (↑) or descending (↓) across the entire
  playlist.
- **Search and filters:** Search by title or channel name, hide watched videos,
  and filter by video length.
- **Remaining watch time:** Shows how many videos match your filters and their
  combined remaining watch time.
- **Playlist cleanup:** Remove individual videos or clear all finished videos
  from Watch Later and your own playlists.
- **Saved preferences:** Remembers your sort order, filters, and view toggle
  between playlist pages (search text is not saved).
- **Theme support:** Automatically matches YouTube's dark and light themes.

## Sort & Filter

Videos without a value for the selected sort (such as live streams or private
videos) are always placed at the end. For upload date and popularity, switch
back to **Show YouTube's list** to use YouTube's built-in sort menu.

| Sort       | Description                                                 |
|------------|-------------------------------------------------------------|
| Date added | Original playlist order (↑ matches YouTube)                 |
| Length     | Video duration                                              |
| Watched %  | Percentage of the video watched                             |
| Time left  | Remaining unwatched duration (e.g. short videos to finish)  |
| Status     | In progress → unwatched → finished (watched ≥ 90%)          |
| Channel    | Channel name (A–Z)                                          |
| Title      | Video title (A–Z)                                           |
| Shuffle    | Random order (click ↑/↓ to reshuffle)                       |

**Filters:**

- **Search:** Matches words in the video title or channel name.
- **Hide finished:** Hides videos watched 90% or more.
- **Length:** Minimum and/or maximum duration in minutes.

## Removing Videos

On Watch Later and your own playlists, you can remove videos directly from the
sorted view:

- **Single video:** Click **✕ Remove**, then **Click again to remove** to
  confirm.
- **All finished videos:** Click **Remove finished** to remove every video
  watched 90% or more after a confirmation prompt.

Your YouTube account is never modified unless you explicitly remove videos.
Removals apply directly on YouTube and cannot be undone here. Refresh the page
to see changes in YouTube's default list.

## Installation

Requires **Firefox 142 or newer**.

To install temporarily from source (active until Firefox restarts):

1. Download or clone this repository.
2. Open `about:debugging#/runtime/this-firefox` in Firefox.
3. Click **Load Temporary Add-on…** and select `manifest.json`.
4. Open any YouTube playlist, such as Watch Later
   (`https://www.youtube.com/playlist?list=WL`).

## Privacy

Playlist Sorter+ collects no data, uses no external servers, and includes no
analytics or tracking. It only communicates with `youtube.com` using your
active signed-in session to load the playlist you open and to remove videos
when you ask it to. Only your sort and filter preferences are saved locally in
Firefox extension storage.

## License

Licensed under the [MIT License](LICENSE).

---

Made with AI. This tool's code, tests and documentation were written by AI, with direction and testing by a human maintainer.
